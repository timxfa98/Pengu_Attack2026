// Holt die Statistikdateien per FTP vom G-Portal-Server und schreibt daraus
// public/data/stats.json, die das Dashboard anzeigt.
//   node scripts/sync.js          -> echte Daten per FTP
//   node scripts/sync.js --demo   -> Beispieldaten
// FTP-Zugangsdaten kommen aus Umgebungsvariablen (lokal: .env, GitHub: Secrets).
const fs = require('fs');
const path = require('path');
const { loadFromDisk, build, makeNamer } = require('../lib/stats');
const { readModpack } = require('../lib/modpack');
const { demoEntries, demoModpack, demoPrevious } = require('../lib/demo');
const { diffEvents, updateMilestones, updateTimeline } = require('../lib/history');

const ROOT = path.join(__dirname, '..');
const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
// Eigener Unterordner: .cache/mods und .cache/vanilla (Modpack-Daten) bleiben beim Abruf erhalten
const CACHE = path.join(ROOT, '.cache', 'server');
const OUT = path.join(ROOT, 'public', 'data', 'stats.json');
const LANG_URL = 'https://cdn.jsdelivr.net/gh/InventivetalentDev/minecraft-assets@1.21.4/assets/minecraft/lang/de_de.json';

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

// Datum aus einer FTP-Verzeichnisliste lesen, z.B. "Dec 15 21:58", "Dec 15 2025" oder "12-15-26 09:58PM"
function parseListDate(raw = '') {
  let m = raw.match(/^(\w{3})\s+(\d{1,2})\s+(?:(\d{1,2}):(\d{2})|(\d{4}))$/);
  if (m && m[1].toLowerCase() in MONTHS) {
    const now = new Date();
    const month = MONTHS[m[1].toLowerCase()];
    if (m[5]) return new Date(Date.UTC(+m[5], month, +m[2]));
    // Ohne Jahresangabe liegt das Datum in den letzten 12 Monaten
    let date = new Date(Date.UTC(now.getUTCFullYear(), month, +m[2], +m[3], +m[4]));
    if (date - now > 86400000) date = new Date(Date.UTC(now.getUTCFullYear() - 1, month, +m[2], +m[3], +m[4]));
    return date;
  }
  m = raw.match(/^(\d{2})-(\d{2})-(\d{2,4})\s+(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (m) {
    const hour = (+m[4] % 12) + (m[6].toUpperCase() === 'PM' ? 12 : 0);
    return new Date(Date.UTC(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[1] - 1, +m[2], hour, +m[5]));
  }
  return null;
}

// Änderungsdatum einer Datei auf dem FTP-Server – je nach Server klappt ein anderer Weg
async function remoteMtime(client, f, remoteFile) {
  if (f.modifiedAt) return { date: f.modifiedAt, via: 'MLSD' };
  const mdtm = await client.lastMod(remoteFile).catch(() => null);
  if (mdtm && !isNaN(mdtm)) return { date: mdtm, via: 'MDTM' };
  const listed = parseListDate(f.rawModifiedAt);
  if (listed) return { date: listed, via: 'LIST' };
  return { date: null, via: `keins (roh: "${f.rawModifiedAt}")` };
}

// Lädt alle JSON-Dateien eines Ordners und übernimmt das Änderungsdatum,
// damit "zuletzt aktiv" stimmt.
async function downloadDir(client, remote, local, { optional = false } = {}) {
  fs.mkdirSync(local, { recursive: true });
  let files;
  try {
    files = (await client.list(remote)).filter((f) => f.isFile && f.name.endsWith('.json'));
  } catch (err) {
    if (optional && !client.closed) return console.warn(`  ${remote} nicht gefunden – übersprungen`);
    throw err;
  }
  const via = new Set();
  for (const f of files) {
    const remoteFile = path.posix.join(remote, f.name);
    const localFile = path.join(local, f.name);
    await client.downloadTo(localFile, remoteFile);
    const mtime = await remoteMtime(client, f, remoteFile);
    via.add(mtime.via);
    if (mtime.date) fs.utimesSync(localFile, mtime.date, mtime.date);
  }
  if (files.length) console.log(`${process.env.GITHUB_ACTIONS ? '::notice title=Sync::' : '  '}${remote}: ${files.length} Dateien, Datum über ${[...via].join(', ')}`);
}

// Ordner, in denen garantiert keine server.properties liegt – spart Zeit bei der Suche
const SKIP_DIRS = new Set(['plugins', 'mods', 'logs', 'libraries', 'versions', 'cache', 'crash-reports', 'config',
  'stats', 'advancements', 'playerdata', 'region', 'data', 'entities', 'poi', 'datapacks', 'DIM-1', 'DIM1']);

// Hoster wie G-Portal legen den Server nicht immer direkt ins FTP-Hauptverzeichnis.
// Deshalb suchen wir den Ordner mit der server.properties (max. 3 Ebenen tief).
async function locateServer(client) {
  const queue = [{ dir: config.remoteDir, depth: 0 }];
  const seen = [];
  while (queue.length && seen.length < 40) {
    const { dir, depth } = queue.shift();
    const entries = await client.list(dir).catch(() => null);
    if (!entries) continue;
    seen.push(`${dir} [${entries.map((e) => e.name + (e.isDirectory ? '/' : '')).join(', ')}]`);
    if (entries.some((e) => e.isFile && e.name === 'server.properties')) return dir;
    if (depth < 3) {
      for (const e of entries) {
        if (e.isDirectory && !e.name.startsWith('.') && !SKIP_DIRS.has(e.name)) queue.push({ dir: path.posix.join(dir, e.name), depth: depth + 1 });
      }
    }
  }
  throw new Error(`server.properties nicht gefunden. Gefunden: ${seen.slice(0, 4).join(' ')}`);
}

// Weltordner zur level-name aus der server.properties suchen (Groß-/Kleinschreibung egal)
async function findWorld(client, root, levelName) {
  const dirs = (await client.list(root)).filter((e) => e.isDirectory);
  const hit = dirs.find((e) => e.name === levelName) || dirs.find((e) => e.name.toLowerCase() === levelName.toLowerCase());
  if (hit) return path.posix.join(root, hit.name);
  const candidates = dirs.map((e) => e.name).filter((n) => !n.startsWith('.') && !SKIP_DIRS.has(n));
  const err = new Error(`Weltordner "${levelName}" nicht gefunden (level-name in der server.properties). `
    + `Ordner im Serververzeichnis "${root}": ${candidates.join(', ') || '–'}. `
    + 'Nach einer Umbenennung legt der Server den Ordner erst beim nächsten Start an – bis dahin bleibt der letzte Stand online.');
  err.noRetry = true; // erneut versuchen bringt hier nichts
  throw err;
}

async function readLevelName(client, root) {
  const file = path.join(CACHE, 'server.properties');
  await client.downloadTo(file, path.posix.join(root, 'server.properties'));
  const match = fs.readFileSync(file, 'utf8').match(/^level-name=(.*)$/m);
  return (match && match[1].trim()) || config.worldName;
}

// Lädt alle .json5-Dateien eines Ordners samt Unterordnern (fehlende Ordner werden übersprungen)
async function downloadTree(client, remote, local) {
  let entries;
  try {
    entries = await client.list(remote);
  } catch (err) {
    if (client.closed) throw err; // Verbindung weg → ganzer Download wird wiederholt
    return; // Ordner gibt es nicht
  }
  fs.mkdirSync(local, { recursive: true });
  for (const e of entries) {
    if (e.isDirectory) await downloadTree(client, path.posix.join(remote, e.name), path.join(local, e.name));
    else if (e.name.endsWith('.json5')) await client.downloadTo(path.join(local, e.name), path.posix.join(remote, e.name));
  }
}

// Deutsche Minecraft-Sprachdatei für Block-, Mob- und Fortschrittsnamen
async function loadLang() {
  try {
    const res = await fetch(LANG_URL);
    if (res.ok) return await res.json();
  } catch {
    // ohne Übersetzung geht es auch – dann englische IDs
  }
  console.warn('  Sprachdatei nicht geladen – Namen bleiben englisch');
  return {};
}

// G-Portal trennt die FTP-Verbindung gelegentlich mitten im Download – dann neu verbinden und nochmal
async function download() {
  const tries = 3;
  for (let i = 1; ; i++) {
    try {
      return await downloadOnce();
    } catch (err) {
      if (i >= tries || err.noRetry || /müssen gesetzt sein|530|Login/i.test(err.message)) throw err;
      console.log(`${process.env.GITHUB_ACTIONS ? '::warning title=Sync::' : '  '}FTP-Versuch ${i} abgebrochen (${err.message}) – neuer Versuch`);
      await new Promise((r) => setTimeout(r, 10000 * i));
    }
  }
}

// Verbindung zum G-Portal-FTP mit den Zugangsdaten aus den Umgebungsvariablen
async function connect() {
  const { Client } = require('basic-ftp');
  const { FTP_HOST, FTP_PORT, FTP_USER, FTP_PASSWORD, FTP_SECURE } = process.env;
  if (!FTP_HOST || !FTP_USER || !FTP_PASSWORD) {
    throw new Error('FTP_HOST, FTP_USER und FTP_PASSWORD müssen gesetzt sein (siehe .env.example)');
  }
  const client = new Client(30000);
  try {
    await client.access({ host: FTP_HOST, port: Number(FTP_PORT || 21), user: FTP_USER, password: FTP_PASSWORD, secure: FTP_SECURE === 'true' });
  } catch (err) {
    client.close();
    throw err;
  }
  return client;
}

async function downloadOnce() {

  const client = await connect();
  try {
    fs.rmSync(CACHE, { recursive: true, force: true });
    fs.mkdirSync(CACHE, { recursive: true });
    const root = await locateServer(client);
    const world = await findWorld(client, root, await readLevelName(client, root));
    console.log(`${process.env.GITHUB_ACTIONS ? '::notice title=Sync::' : '  '}Server gefunden in "${root}", Welt: "${world}"`);
    // Ältere Versionen speichern Spielerdaten in <welt>/stats, neuere in <welt>/players/stats.
    // Den Ordner legt Minecraft erst an, wenn ein Spieler auf dem Server war.
    const worldEntries = (await client.list(world)).map((e) => e.name);
    let base = world;
    if (!worldEntries.includes('stats') && worldEntries.includes('players')) base = path.posix.join(world, 'players');
    const baseEntries = base === world ? worldEntries : (await client.list(base)).map((e) => e.name);
    if (!baseEntries.includes('stats')) {
      const msg = `Noch keine Statistiken – "${base}/stats" fehlt. Inhalt von ${base}: ${baseEntries.join(', ')}`;
      console.log(`${process.env.GITHUB_ACTIONS ? '::warning title=Sync::' : '  '}${msg}`);
    }
    await downloadDir(client, path.posix.join(base, 'stats'), path.join(CACHE, 'stats'), { optional: true });
    await downloadDir(client, path.posix.join(base, 'advancements'), path.join(CACHE, 'advancements'), { optional: true });
    for (const file of ['usercache.json', 'whitelist.json', 'ops.json']) {
      await client.downloadTo(path.join(CACHE, file), path.posix.join(root, file)).catch(() => {});
    }
    // FTB-Modpack: Quests, Teams und Chunks (nur wenn vorhanden)
    if (worldEntries.includes('ftbquests') || worldEntries.includes('ftbteams')) {
      const ftb = path.join(CACHE, 'ftb');
      const quests = path.posix.join(root, 'config', 'ftbquests', 'quests');
      for (const [remote, local] of [
        [path.posix.join(quests, 'chapters'), 'chapters'],
        [path.posix.join(quests, 'lang', 'en_us'), 'lang'],
        [path.posix.join(world, 'ftbquests'), 'progress'],
        [path.posix.join(world, 'ftbteams', 'player'), 'teams/player'],
        [path.posix.join(world, 'ftbteams', 'party'), 'teams/party'],
        [path.posix.join(world, 'ftbchunks'), 'chunks'],
      ]) {
        await downloadTree(client, remote, path.join(ftb, local));
      }
      // Kapitelgruppen (Reihenfolge und Überschriften im Questbuch)
      await client.downloadTo(path.join(ftb, 'chapter_groups.json5'), path.posix.join(quests, 'chapter_groups.json5')).catch(() => {});
    }
    return path.posix.basename(world); // Name des Weltordners, z. B. "mrp"
  } finally {
    client.close();
  }
}

// Stammt der letzte Stand aus einer anderen Welt, beginnen Verlauf, Meilensteine und Live-Feed neu –
// sonst kämen die Diagramme der alten Welt mit einem Knick auf null weiter.
function sameWorld(prev, data) {
  if (!prev || data.demo) return prev;
  if (String(prev.world || '').toLowerCase() === String(data.world || '').toLowerCase()) return prev;
  const msg = `Neue Welt "${data.world}" (vorher "${prev.world || 'unbekannt'}") – Verlauf, Meilensteine und Live-Feed starten neu`;
  console.log(`${process.env.GITHUB_ACTIONS ? '::notice title=Sync::' : '  '}${msg}`);
  return null;
}

// Fehlende Namen bei Mojang nachschlagen (klappt nur bei Premium-Accounts / online-mode)
async function resolveNames(entries) {
  for (const e of entries.filter((x) => !x.name)) {
    try {
      const res = await fetch(`https://sessionserver.mojang.com/session/minecraft/profile/${e.uuid.replace(/-/g, '')}`);
      if (res.ok) e.name = (await res.json()).name;
    } catch {
      // offline – dann bleibt die gekürzte UUID
    }
    e.name ||= e.uuid.slice(0, 8);
  }
  return entries;
}

// Letzter veröffentlichter Stand: auf GitHub von der Live-Seite, lokal aus public/data
async function loadPrevious() {
  const repo = process.env.GITHUB_REPOSITORY;
  if (repo) {
    const [owner, name] = repo.split('/');
    // Ein paar Versuche, sonst ginge der gesammelte Verlauf (Tode usw.) verloren
    for (let i = 0; i < 3; i++) {
      try {
        const res = await fetch(`https://${owner.toLowerCase()}.github.io/${name}/data/stats.json?${Date.now()}`);
        if (res.ok) return await res.json();
        if (res.status === 404) return null;
      } catch {}
      await new Promise((r) => setTimeout(r, 3000));
    }
    console.log('::warning title=Sync::Letzter Stand nicht abrufbar – Verlauf startet neu');
    return null;
  }
  try { return JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { return null; }
}

// Neue Ereignisse (Tode, Bosse, Erfolge, Titel …) an den gesammelten Verlauf hängen und in den Feed mischen
const HISTORY_DAYS = 60;
function addHistory(data, prev, namer) {
  const fresh = [...diffEvents(prev, data, namer), ...updateMilestones(prev, data)];
  const old = prev && prev.demo === data.demo && Array.isArray(prev.history) ? prev.history : [];
  const cutoff = Date.now() - HISTORY_DAYS * 86400000;
  data.history = [...fresh, ...old].filter((e) => e.t > cutoff).sort((a, b) => b.t - a.t).slice(0, 500);
  data.feed = [...data.feed, ...data.history].sort((a, b) => b.t - a.t).slice(0, 150);
  for (const p of data.players) {
    p.recent = [...p.recent, ...data.history.filter((e) => e.uuid === p.uuid)].sort((a, b) => b.t - a.t).slice(0, 25);
  }
  updateTimeline(prev, data);
  if (fresh.length) console.log(`  ${fresh.length} neue Ereignisse im Verlauf`);
}

async function sync({ demo = false } = {}) {
  const lang = await loadLang();
  const namer = makeNamer(lang);
  let entries;
  let modpack = null;
  let world = 'demo';
  if (demo) {
    entries = demoEntries();
    modpack = demoModpack();
  } else {
    world = await download();
    entries = await resolveNames(loadFromDisk(CACHE));
    const ftb = path.join(CACHE, 'ftb');
    if (fs.existsSync(ftb)) modpack = readModpack(ftb, { name: config.modpack || 'Modpack', itemName: namer.item, text: namer.text, entityName: namer.entity, advancement: namer.advancement, prettify: namer.prettify });
  }
  // Eigene Titel aus config.json (Spieler-ID -> Liste von Titeln), erscheinen sobald der Spieler auf dem Server war
  const data = { ...build(entries, { modpack, lang }), demo, world, refreshSeconds: config.refreshSeconds, syncEndpoint: config.syncEndpoint || '', customTitles: config.titles || {} };
  addHistory(data, demo ? demoPrevious(data) : sameWorld(await loadPrevious(), data), namer);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(data));
  console.log(`  ${data.players.length} Spieler -> ${path.relative(ROOT, OUT)}`);
  return data;
}

module.exports = { sync, connect, locateServer, downloadTree, findWorld, sameWorld };

if (require.main === module) {
  sync({ demo: process.argv.includes('--demo') }).catch((err) => {
    console.error('  Sync fehlgeschlagen:', err.message);
    // Auf GitHub als Fehler-Hinweis ausgeben, damit er auch ohne Log-Ansicht sichtbar ist
    if (process.env.GITHUB_ACTIONS) console.log(`::error title=Sync fehlgeschlagen::${err.message}`);
    process.exit(1);
  });
}
