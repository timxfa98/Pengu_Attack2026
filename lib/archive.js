// Minimale Leser für ZIP/JAR- und TAR.GZ-Archive – ohne zusätzliche Abhängigkeiten.
// ZIP liest nur das Inhaltsverzeichnis und entpackt einzelne Dateien bei Bedarf,
// damit auch große Mod-Jars nicht komplett im Speicher landen.
const fs = require('fs');
const zlib = require('zlib');

function openZip(src) {
  let size, read, close = () => {};
  if (Buffer.isBuffer(src)) {
    size = src.length;
    read = (o, l) => src.subarray(o, o + l);
  } else {
    const fd = fs.openSync(src, 'r');
    size = fs.fstatSync(fd).size;
    read = (o, l) => { const b = Buffer.alloc(l); fs.readSync(fd, b, 0, l, o); return b; };
    close = () => fs.closeSync(fd);
  }
  try {
    const tailLen = Math.min(size, 65557);
    const tail = read(size - tailLen, tailLen);
    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('keine ZIP-Datei');
    let count = tail.readUInt16LE(eocd + 10);
    let cdSize = tail.readUInt32LE(eocd + 12);
    let cdOff = tail.readUInt32LE(eocd + 16);
    // ZIP64: echte Werte stehen in einem eigenen Verzeichnis-Ende
    if ((cdOff === 0xffffffff || count === 0xffff) && eocd >= 20 && tail.readUInt32LE(eocd - 20) === 0x07064b50) {
      const z = read(Number(tail.readBigUInt64LE(eocd - 12)), 56);
      count = Number(z.readBigUInt64LE(32));
      cdSize = Number(z.readBigUInt64LE(40));
      cdOff = Number(z.readBigUInt64LE(48));
    }
    const cd = read(cdOff, cdSize);
    const entries = new Map();
    let p = 0;
    for (let i = 0; i < count && p + 46 <= cd.length; i++) {
      if (cd.readUInt32LE(p) !== 0x02014b50) break;
      const nlen = cd.readUInt16LE(p + 28), xlen = cd.readUInt16LE(p + 30), clen = cd.readUInt16LE(p + 32);
      const name = cd.toString('utf8', p + 46, p + 46 + nlen);
      let csize = cd.readUInt32LE(p + 20), off = cd.readUInt32LE(p + 42);
      const usize = cd.readUInt32LE(p + 24);
      // ZIP64-Zusatzfeld für große Offsets
      if (csize === 0xffffffff || off === 0xffffffff) {
        let x = p + 46 + nlen;
        const end = x + xlen;
        while (x + 4 <= end) {
          const id = cd.readUInt16LE(x), len = cd.readUInt16LE(x + 2);
          if (id === 1) {
            let q = x + 4;
            if (usize === 0xffffffff) q += 8;
            if (csize === 0xffffffff) { csize = Number(cd.readBigUInt64LE(q)); q += 8; }
            if (off === 0xffffffff) off = Number(cd.readBigUInt64LE(q));
          }
          x += 4 + len;
        }
      }
      if (!name.endsWith('/')) entries.set(name, { method: cd.readUInt16LE(p + 10), csize, off });
      p += 46 + nlen + xlen + clen;
    }
    return {
      names: () => [...entries.keys()],
      has: (name) => entries.has(name),
      read(name) {
        const e = entries.get(name);
        if (!e) return null;
        const h = read(e.off, 30);
        const start = e.off + 30 + h.readUInt16LE(26) + h.readUInt16LE(28);
        const raw = read(start, e.csize);
        if (e.method === 0) return Buffer.from(raw);
        if (e.method === 8) return zlib.inflateRawSync(raw);
        throw new Error(`Komprimierung ${e.method} nicht unterstützt`);
      },
      close,
    };
  } catch (err) {
    close();
    throw err;
  }
}

// TAR (z. B. GitHub-Archive): liefert { name, data } für jede Datei; lange Pfade stehen in PAX-Kopfzeilen
function* readTar(buf) {
  const str = (b, o, l) => { const s = b.toString('utf8', o, o + l); const z = s.indexOf('\0'); return z >= 0 ? s.slice(0, z) : s; };
  let p = 0, pax = null;
  while (p + 512 <= buf.length) {
    const h = buf.subarray(p, p + 512);
    if (h[0] === 0 && h.every((b) => b === 0)) break;
    let name = str(h, 0, 100);
    const size = parseInt(str(h, 124, 12).trim() || '0', 8);
    const type = String.fromCharCode(h[156] || 48);
    const prefix = h.toString('utf8', 257, 262) === 'ustar' ? str(h, 345, 155) : '';
    if (prefix) name = `${prefix}/${name}`;
    const data = buf.subarray(p + 512, p + 512 + size);
    p += 512 + Math.ceil(size / 512) * 512;
    if (type === 'x') {
      pax = {};
      for (const line of data.toString('utf8').split('\n')) {
        const m = line.match(/^\d+ ([^=]+)=(.*)$/);
        if (m) pax[m[1]] = m[2];
      }
      continue;
    }
    if (type === 'g') continue;
    if (pax?.path) name = pax.path;
    pax = null;
    if (type === '0' || type === '\0') yield { name, data };
  }
}

const readTarGz = (buf) => readTar(zlib.gunzipSync(buf));

module.exports = { openZip, readTar, readTarGz };
