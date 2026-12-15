// Einmalige Untersuchung: Wie legt das Modpack seine Daten ab?
// Gibt Ordnerstruktur und Dateianfänge als GitHub-Hinweise aus.
const path = require('path');

const note = (msg) => console.log(`${process.env.GITHUB_ACTIONS ? '::notice title=Inspect::' : '  '}${msg.replace(/\s+/g, ' ').slice(0, 1800)}`);

async function tree(client, dir, depth, out) {
  const entries = await client.list(dir).catch(() => null);
  if (!entries) return out.push(`${dir} (fehlt)`);
  const files = entries.filter((e) => e.isFile);
  out.push(`${dir}: ${entries.filter((e) => e.isDirectory).map((e) => e.name + '/').join(' ')} | ${files.length} Dateien: ${files.slice(0, 6).map((e) => e.name).join(' ')}`);
  if (depth > 0) for (const e of entries.filter((x) => x.isDirectory).slice(0, 12)) await tree(client, path.posix.join(dir, e.name), depth - 1, out);
}

async function head(client, file, chars = 700) {
  const chunks = [];
  const { Writable } = require('stream');
  const sink = new Writable({ write(c, _e, cb) { chunks.push(c); cb(); } });
  await client.downloadTo(sink, file).catch((err) => chunks.push(Buffer.from('FEHLER ' + err.message)));
  return Buffer.concat(chunks).toString('utf8').slice(0, chars);
}

async function firstFile(client, dir, ext) {
  const entries = await client.list(dir).catch(() => []);
  const f = entries.find((e) => e.isFile && e.name.endsWith(ext));
  if (f) return path.posix.join(dir, f.name);
  for (const d of entries.filter((e) => e.isDirectory)) {
    const hit = await firstFile(client, path.posix.join(dir, d.name), ext);
    if (hit) return hit;
  }
  return null;
}

async function inspect(client, root, world) {
  const out = [];
  for (const [dir, depth] of [[world + '/ftbquests', 1], [world + '/ftbteams', 1], [world + '/ftbchunks', 1], [world + '/players', 0],
    [root + '/config/ftbquests', 2], [root + '/kubejs', 0], [world + '/serverconfig', 0]]) {
    await tree(client, dir, depth, out);
  }
  out.forEach(note);
  for (const dir of [world + '/ftbquests', world + '/ftbteams', world + '/ftbchunks', root + '/config/ftbquests/quests', world + '/players/advancements']) {
    const file = await firstFile(client, dir, dir.endsWith('advancements') ? '.json' : '.snbt');
    if (file) note(`${file} => ${await head(client, file)}`);
  }
}

module.exports = { inspect };
