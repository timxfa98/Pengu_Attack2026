// Einmalige Untersuchung: Wie legt das Modpack seine Daten ab?
// Gibt Ordnerstruktur und Dateianfänge als GitHub-Hinweise aus (max. 10 pro Schritt, daher gebündelt).
const path = require('path');
const { Writable } = require('stream');

const lines = [];
const add = (msg) => lines.push(msg.replace(/\s+/g, ' '));

async function tree(client, dir, depth) {
  const entries = await client.list(dir).catch(() => null);
  if (!entries) return add(`${dir} (fehlt)`);
  const files = entries.filter((e) => e.isFile);
  add(`${dir}: ${entries.filter((e) => e.isDirectory).map((e) => e.name + '/').join(' ')} | ${files.length} Dateien: ${files.slice(0, 8).map((e) => e.name).join(' ')}`);
  if (depth > 0) for (const e of entries.filter((x) => x.isDirectory).slice(0, 12)) await tree(client, path.posix.join(dir, e.name), depth - 1);
}

async function head(client, file, chars) {
  const chunks = [];
  const sink = new Writable({ write(c, _e, cb) { chunks.push(c); cb(); } });
  await client.downloadTo(sink, file).catch((err) => chunks.push(Buffer.from('FEHLER ' + err.message)));
  return Buffer.concat(chunks).toString('utf8').slice(0, chars);
}

async function firstFile(client, dir) {
  const entries = await client.list(dir).catch(() => []);
  const f = entries.find((e) => e.isFile && /\.(json5?|snbt)$/.test(e.name));
  if (f) return path.posix.join(dir, f.name);
  for (const d of entries.filter((e) => e.isDirectory)) {
    const hit = await firstFile(client, path.posix.join(dir, d.name));
    if (hit) return hit;
  }
  return null;
}

async function inspect(client, root, world) {
  const cfg = path.posix.join(root, 'config', 'ftbquests');
  await tree(client, cfg, 3);
  for (const dir of ['kubejs', 'serverconfig']) await tree(client, path.posix.join(dir === 'kubejs' ? root : world, dir), 0);
  for (const [file, chars] of [
    [await firstFile(client, path.posix.join(world, 'ftbquests')), 2500],
    [path.posix.join(world, 'ftbteams', 'ftbteams.json5'), 600],
    [await firstFile(client, path.posix.join(world, 'ftbteams', 'player')), 1200],
    [await firstFile(client, path.posix.join(world, 'ftbteams', 'server')), 800],
    [await firstFile(client, path.posix.join(world, 'ftbchunks')), 1500],
    [await firstFile(client, path.posix.join(cfg, 'quests', 'chapters')), 2500],
    [await firstFile(client, path.posix.join(cfg, 'quests', 'lang')), 1500],
    [await firstFile(client, path.posix.join(world, 'players', 'advancements')), 1200],
  ]) {
    if (file) add(`### ${file} => ${await head(client, file, chars)}`);
  }
  // In höchstens 8 Hinweise bündeln
  const text = lines.join(' ⏎ ');
  const size = Math.ceil(text.length / 8);
  for (let i = 0; i < text.length; i += size) {
    console.log(`${process.env.GITHUB_ACTIONS ? '::notice title=Inspect::' : ''}${text.slice(i, i + size)}`);
  }
}

module.exports = { inspect };
