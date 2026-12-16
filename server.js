// PenguAttack 2026 – kleiner Webserver ohne Framework. Liefert das Dashboard aus und
// gleicht in einem festen Intervall die Daten per FTP mit dem Minecraft-Server ab.
//   node server.js           -> echte Daten (FTP-Zugang in .env)
//   node server.js --demo    -> Beispieldaten
// Wer das Dashboard über GitHub Pages hostet, braucht diese Datei nicht.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { sync } = require('./scripts/sync');

const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
const demo = process.argv.includes('--demo');
const port = Number(process.env.PORT || config.port);

const PUBLIC = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

async function runSync() {
  try {
    await sync({ demo });
  } catch (err) {
    console.error('  Sync fehlgeschlagen:', err.message);
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const file = path.join(PUBLIC, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
  if (!file.startsWith(PUBLIC)) {
    res.writeHead(403);
    return res.end();
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404);
      return res.end('Not found');
    }
    res.writeHead(200, { 'Content-Type': (MIME[path.extname(file)] || 'application/octet-stream') + '; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(data);
  });
});

runSync().then(() => {
  if (!demo) setInterval(runSync, config.syncSeconds * 1000);
  server.listen(port, () => {
    console.log(`\n  PenguAttack 2026 Dashboard läuft auf http://localhost:${port}`);
    console.log(demo ? '  Modus: DEMO (Beispieldaten)\n' : `  FTP-Sync alle ${config.syncSeconds} s\n`);
  });
});
