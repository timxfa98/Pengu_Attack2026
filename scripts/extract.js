// Liest Rezepte, Items, Texturen, Mod-Infos und Quests für die Reiter „Crafting“ und „Wiki“ aus.
//
//   node scripts/extract.js                 Mod-Jars per FTP vom Server (GitHub-Workflow „Modpack-Daten“)
//   node scripts/extract.js --vanilla       nur Vanilla-Minecraft (lokal ohne Zugangsdaten)
//   node scripts/extract.js --mods <ordner> Jars aus einem lokalen Ordner
//
// Ergebnis: .cache/modpack-out/ (meta.json, items.json, recipes.json, quests.json, tex/, logo/)
// Der Workflow legt diesen Ordner in den Branch „modpack-data“; das Deployment kopiert ihn nach public/data/modpack.
const fs = require('fs');
const path = require('path');
const { openZip, readTarGz } = require('../lib/archive');
const { Collector, prettify } = require('../lib/collector');
const { readModpack } = require('../lib/modpack');

const ROOT = path.join(__dirname, '..');
const CACHE = path.join(ROOT, '.cache');
const OUT = path.join(CACHE, 'modpack-out');
const MOD_CACHE = path.join(CACHE, 'mods');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const log = (msg, level = 'notice') => console.log(process.env.GITHUB_ACTIONS ? `::${level} title=Modpack-Daten::${msg}` : `  ${msg}`);

async function fetchBuffer(url, file) {
  if (file && fs.existsSync(file)) return fs.readFileSync(file);
  for (let i = 1; i <= 3; i++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (file) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, buf); }
      return buf;
    } catch (err) {
      if (i === 3) throw new Error(`${url}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 3000 * i));
    }
  }
}

// ---------- Vanilla: offizieller Minecraft-Client der Server-Version (enthält Rezepte, Tags, Modelle, Texturen) ----------
async function addVanilla(col, mc) {
  const file = path.join(CACHE, 'vanilla', `client-${mc}.jar`);
  if (!fs.existsSync(file)) {
    const manifest = JSON.parse(await fetchBuffer('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'));
    const entry = manifest.versions.find((v) => v.id === mc);
    if (!entry) throw new Error(`Minecraft ${mc} nicht im Versionsverzeichnis`);
    const version = JSON.parse(await fetchBuffer(entry.url));
    await fetchBuffer(version.downloads.client.url, file);
  }
  const zip = openZip(file);
  let n = 0;
  for (const name of zip.names()) {
    if (name.startsWith('data/') || name.startsWith('assets/')) { col.ingest(name, () => zip.read(name)); n++; }
  }
  col.openZips = col.openZips || [];
  col.openZips.push(zip);
  log(`Vanilla ${mc}: ${n} Dateien`);
  // Deutsche Namen der Vanilla-Items
  try {
    const de = await fetchBuffer(`https://cdn.jsdelivr.net/gh/InventivetalentDev/minecraft-assets@${mc}/assets/minecraft/lang/de_de.json`, path.join(CACHE, 'vanilla', `${mc}-de_de.json`));
    col.ingest('assets/minecraft/lang/de_de.json', () => de);
  } catch (err) {
    log(`Deutsche Vanilla-Namen nicht geladen: ${err.message}`, 'warning');
  }
}

// ---------- Mod-Jars (inkl. eingebetteter Jars unter META-INF/jarjar) ----------
function manifestVersion(zip) {
  const mf = zip.has('META-INF/MANIFEST.MF') ? zip.read('META-INF/MANIFEST.MF').toString('utf8') : '';
  return (mf.match(/^Implementation-Version:\s*(.+)$/m) || [])[1]?.trim() || '';
}
function addJar(col, src, label, depth = 0) {
  let zip;
  try { zip = openZip(src); } catch (err) { log(`${label}: ${err.message}`, 'warning'); return; }
  const source = { file: label, version: manifestVersion(zip), read: (name) => zip.read(name) };
  for (const name of zip.names()) {
    if (depth === 0 && /^META-INF\/jarjar\/.+\.jar$/.test(name)) { addJar(col, zip.read(name), `${label} › ${path.basename(name)}`, 1); continue; }
    col.ingest(name, () => zip.read(name), source);
  }
  // Datei bleibt offen, solange Texturen/Logos daraus noch gelesen werden; wird am Ende geschlossen
  col.openZips = col.openZips || [];
  col.openZips.push(zip);
}

function addDir(col, dir, prefix) {
  if (!fs.existsSync(dir)) return 0;
  let n = 0;
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full, `${rel}${e.name}/`);
      else { col.ingest(`${prefix}${rel}${e.name}`, () => fs.readFileSync(full)); n++; }
    }
  };
  walk(dir, '');
  return n;
}

// ---------- Vom Server holen ----------
// Ordner spiegeln: nur neue oder geänderte Dateien laden (Größe + Änderungszeit laut FTP), gelöschte entfernen.
// Der Stand steht in einer kleinen Manifest-Datei, die mit dem Actions-Cache erhalten bleibt.
async function mirror(client, remote, local, manifest, stats = { total: 0, fresh: 0 }) {
  let entries;
  try { entries = await client.list(remote); } catch (err) { if (client.closed) throw err; return stats; }
  fs.mkdirSync(local, { recursive: true });
  const names = new Set(entries.map((e) => e.name));
  // Leere Liste kann ein FTP-Aussetzer sein – dann lieber nichts löschen
  if (names.size) for (const f of fs.readdirSync(local)) if (!names.has(f)) fs.rmSync(path.join(local, f), { recursive: true, force: true });
  for (const e of entries) {
    const r = path.posix.join(remote, e.name);
    const l = path.join(local, e.name);
    if (e.isDirectory) { await mirror(client, r, l, manifest, stats); continue; }
    stats.total++;
    const stamp = `${e.size}|${e.rawModifiedAt || ''}`;
    if (manifest[r] === stamp && fs.existsSync(l)) continue;
    await client.downloadTo(l, r);
    manifest[r] = stamp;
    stats.fresh++;
  }
  return stats;
}

async function fromServer() {
  const { connect, locateServer, downloadTree } = require('./sync');
  const info = { mc: null, loader: null };
  const tries = 5;
  for (let attempt = 1; attempt <= tries; attempt++) {
    const client = await connect();
    try {
      const root = await locateServer(client);
      // Versionen aus dem libraries-Ordner (NeoForge-Server)
      const list = async (p) => (await client.list(path.posix.join(root, p)).catch(() => [])).filter((e) => e.isDirectory).map((e) => e.name);
      // Auf dem Server können Bibliotheken mehrerer Versionen liegen. Welche NeoForge-Version wirklich startet,
      // steht im Startskript (run.sh/run.bat bzw. user_jvm_args) – daraus folgt die Minecraft-Version.
      const byVersion = (a, b) => a.localeCompare(b, 'en', { numeric: true });
      const mcDirs = (await list('libraries/net/minecraft/server')).map((v) => v.split('-')[0]).sort(byVersion);
      const neoDirs = (await list('libraries/net/neoforged/neoforge')).sort(byVersion);
      let neo = null;
      fs.mkdirSync(CACHE, { recursive: true });
      for (const file of ['run.sh', 'run.bat', 'user_jvm_args.txt', 'startserver.sh']) {
        const tmp = path.join(CACHE, 'run-script.txt');
        try {
          await client.downloadTo(tmp, path.posix.join(root, file));
          const m = fs.readFileSync(tmp, 'utf8').match(/neoforged[\\/]neoforge[\\/]([0-9][^\\/\s]*)/);
          if (m) { neo = m[1]; break; }
        } catch {
          // Datei gibt es nicht – nächste probieren
        }
      }
      neo = neo || neoDirs.pop() || null;
      // NeoForge 21.1.x gehört zu Minecraft 1.21.1, ab 26.x tragen beide dieselbe Jahresversion
      let mcv = null;
      if (neo) {
        const [a, b] = neo.split('.').map(Number);
        const prefix = a >= 26 ? `${a}.${b}` : b ? `1.${a}.${b}` : `1.${a}`;
        mcv = mcDirs.filter((v) => v === prefix || v.startsWith(prefix + '.') || (a >= 26 && v.startsWith(prefix))).pop() || (a >= 26 ? null : prefix);
      }
      info.mc = mcv || mcDirs.pop() || null;
      info.loader = neo ? `NeoForge ${neo}` : null;
      log(`Minecraft ${info.mc}, ${info.loader || 'Loader unbekannt'} (gefunden: Minecraft ${mcDirs.join(', ') || '–'})`);

      // Mod-Jars: nur geänderte neu laden (Größe vergleichen), entfernte löschen
      const jars = (await client.list(path.posix.join(root, 'mods'))).filter((f) => f.isFile && f.name.endsWith('.jar'));
      fs.mkdirSync(MOD_CACHE, { recursive: true });
      const keep = new Set(jars.map((j) => j.name));
      for (const f of fs.readdirSync(MOD_CACHE)) if (!keep.has(f)) fs.rmSync(path.join(MOD_CACHE, f));
      let fresh = 0;
      for (const j of jars) {
        const local = path.join(MOD_CACHE, j.name);
        if (fs.existsSync(local) && fs.statSync(local).size === j.size) continue;
        await client.downloadTo(local, path.posix.join(root, 'mods', j.name));
        fresh++;
      }
      log(`${jars.length} Mod-Jars auf dem Server, ${fresh} neu geladen`);

      // KubeJS-Daten (eigene Rezepte/Tags/Items des Modpacks) und Quests
      const manifestFile = path.join(CACHE, 'kubejs-manifest.json');
      let manifest = {};
      try { manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')); } catch { /* erster Lauf */ }
      const kjs = { total: 0, fresh: 0 };
      try {
        await mirror(client, path.posix.join(root, 'kubejs', 'data'), path.join(CACHE, 'kubejs', 'data'), manifest, kjs);
        await mirror(client, path.posix.join(root, 'kubejs', 'assets'), path.join(CACHE, 'kubejs', 'assets'), manifest, kjs);
      } finally {
        fs.writeFileSync(manifestFile, JSON.stringify(manifest)); // auch bei Abbruch: Geladenes nicht nochmal holen
      }
      if (kjs.total) log(`KubeJS: ${kjs.total} Dateien, ${kjs.fresh} neu geladen`);
      const ftb = path.join(CACHE, 'extract-ftb');
      fs.rmSync(ftb, { recursive: true, force: true });
      const quests = path.posix.join(root, 'config', 'ftbquests', 'quests');
      await downloadTree(client, path.posix.join(quests, 'chapters'), path.join(ftb, 'chapters'));
      await downloadTree(client, path.posix.join(quests, 'lang', 'en_us'), path.join(ftb, 'lang'));
      await client.downloadTo(path.join(ftb, 'chapter_groups.json5'), path.posix.join(quests, 'chapter_groups.json5')).catch(() => {});
      return info;
    } catch (err) {
      if (attempt === tries || /530|Login/i.test(err.message)) throw err;
      // Meist belegt gerade der Statistik-Abruf (Workflow „Sync & Deploy“) die Verbindung – der dauert etwa eine Minute
      log(`Verbindung abgebrochen (${err.message}) – neuer Versuch in 75 s`, 'warning');
      await new Promise((r) => setTimeout(r, 75000));
    } finally {
      client.close();
    }
  }
  return info;
}

// ---------- Ausgabe ----------
function writeOutput(col, built, quests) {
  // Inhalt leeren statt Ordner löschen (unter Windows kann der Ordner selbst gesperrt sein)
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) fs.rmSync(path.join(OUT, f), { recursive: true, force: true });
  // Texturen: tex/<namespace>/<pfad>.png
  let missing = 0;
  built.items.tex = built.texList.map((t) => {
    const [ns, p] = t.split(':');
    const rel = `${ns}/${p}.png`;
    try {
      const buf = col.textures.get(t)();
      fs.mkdirSync(path.join(OUT, 'tex', path.dirname(rel)), { recursive: true });
      fs.writeFileSync(path.join(OUT, 'tex', rel), buf);
    } catch { missing++; }
    return rel;
  });
  // Mod-Logos
  for (const mod of built.meta.mods) {
    const src = col.mods.get(mod.id);
    if (!src?.getLogo) continue;
    try {
      const buf = src.getLogo();
      if (!buf || buf.length > 400000) continue;
      const ext = path.extname(src.logoFile).toLowerCase() || '.png';
      fs.mkdirSync(path.join(OUT, 'logo'), { recursive: true });
      fs.writeFileSync(path.join(OUT, 'logo', `${mod.id}${ext}`), buf);
      mod.logo = `logo/${mod.id}${ext}`;
    } catch {
      // kein Logo – egal
    }
  }
  const write = (name, obj) => fs.writeFileSync(path.join(OUT, name), JSON.stringify(obj));
  write('meta.json', built.meta);
  write('items.json', built.items);
  write('recipes.json', { ings: built.crafting.ings, crafting: built.crafting.recipes, other: built.other.recipes });
  write('quests.json', quests);
  return missing;
}

async function main() {
  const col = new Collector();
  let info = { mc: opt('--mc'), loader: null };
  const modsDir = opt('--mods');
  if (!flag('--vanilla') && !modsDir) info = { ...info, ...(await fromServer()) };
  const mc = info.mc || opt('--mc') || '1.21.1';

  await addVanilla(col, mc);
  const jarDir = modsDir || (flag('--vanilla') ? null : MOD_CACHE);
  if (jarDir && fs.existsSync(jarDir)) {
    const jars = fs.readdirSync(jarDir).filter((f) => f.endsWith('.jar')).sort();
    for (const f of jars) addJar(col, path.join(jarDir, f), f);
    log(`${jars.length} Mod-Jars ausgewertet, ${col.mods.size} Mods erkannt`);
  }
  // KubeJS zuletzt: überschreibt Rezepte und ergänzt Tags wie ein Datapack
  const kjs = addDir(col, path.join(CACHE, 'kubejs', 'data'), 'data/') + addDir(col, path.join(CACHE, 'kubejs', 'assets'), 'assets/');
  if (kjs && !flag('--vanilla') && !modsDir) log(`KubeJS-Dateien übernommen: ${kjs}`);

  const built = col.build({ mc, loader: info.loader });

  // Quests vollständig fürs Wiki (nur wenn vom Server geholt)
  let quests = { chapters: [] };
  const ftb = path.join(CACHE, 'extract-ftb');
  if (!flag('--vanilla') && !modsDir && fs.existsSync(ftb)) {
    const itemName = (id) => built.items.items[id.includes(':') ? id : `minecraft:${id}`]?.[0] || prettify(id);
    const text = (key) => col.lang.de_de[key] || col.lang.en_us[key] || null;
    quests = { chapters: readModpack(ftb, { name: 'Quests', itemName, text, prettify, full: true }).chapters };
  }

  // Ohne Server: Beispiel-Quests, damit das Wiki lokal etwas zeigt
  if (!quests.chapters.length && (flag('--vanilla') || modsDir)) {
    const { demoModpack } = require('../lib/demo');
    quests = { demo: true, chapters: demoModpack().chapters.map((c) => ({ ...c, quests: c.quests.map((q) => ({ ...q, items: q.icon ? [q.icon] : [] })) })) };
  }
  const missing = writeOutput(col, built, quests);
  for (const z of col.openZips || []) z.close();
  // Lokal direkt in die Website kopieren (im Workflow übernimmt das der Branch „modpack-data“)
  if (!process.env.GITHUB_ACTIONS) {
    const target = path.join(ROOT, 'public', 'data', 'modpack');
    fs.rmSync(target, { recursive: true, force: true });
    fs.cpSync(OUT, target, { recursive: true });
  }
  const c = built.meta.counts;
  log(`Fertig: ${c.items} Items, ${c.crafting} Werkbank-Rezepte, ${c.other} weitere Rezepte, ${built.meta.mods.length} Mods, ${quests.chapters.length} Quest-Kapitel${missing ? `, ${missing} Texturen fehlen` : ''}`);
}

main().catch((err) => {
  console.error('  Fehlgeschlagen:', err.stack || err.message);
  if (process.env.GITHUB_ACTIONS) console.log(`::error title=Modpack-Daten fehlgeschlagen::${err.message}`);
  process.exit(1);
});
