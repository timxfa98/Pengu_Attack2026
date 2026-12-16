// Klick auf den Pinguin in der Übersicht: Die Figur zerplatzt in Blöcke wie im Intro,
// dann baut sich eine Minecraft-Figur Block für Block auf und bleibt stehen.
// Jeder weitere Klick wechselt zur nächsten Figur (der Pinguin ist wieder mit dabei).
(() => {
  const btn = document.querySelector('.hero-figure');
  const img = btn?.querySelector('img');
  const tag = btn?.querySelector('.nametag');
  if (!btn || !img) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Figuren als 12×12-Pixelraster ----------
  // Grundfläche aus leicht variierenden Farbtönen (fest gemischt, damit sie nicht flackert),
  // darauf das Gesicht als Liste von Zellen.
  function noiseFill(colors, seed) {
    let s = seed;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    return Array.from({ length: 12 }, () => Array.from({ length: 12 }, () => colors[Math.floor(rnd() * colors.length)]));
  }
  function paint(grid, color, cells) {
    for (const [x, y, w = 1, h = 1] of cells) for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) grid[j][i] = color;
    return grid;
  }
  const toList = (grid) => grid.flatMap((row, y) => row.map((color, x) => (color ? { x, y, color } : null))).filter(Boolean);

  const FIGURES = [
    {
      name: 'Creeper',
      make() {
        const g = noiseFill(['#5fb04a', '#4f9c3d', '#72c45a', '#5fb04a', '#8bd36f'], 7);
        paint(g, '#101410', [[2, 3, 3, 2], [7, 3, 3, 2], [5, 5, 2, 2], [4, 7, 4, 2], [4, 9, 1, 2], [7, 9, 1, 2]]);
        return g;
      },
    },
    {
      name: 'Schwein',
      make() {
        const g = noiseFill(['#f0a5a2', '#eb9a98', '#f4b1ae'], 11);
        paint(g, '#ffffff', [[2, 4], [9, 4]]);
        paint(g, '#1d1d1d', [[3, 4], [8, 4]]);
        paint(g, '#d97b80', [[3, 6, 6, 3]]);
        paint(g, '#8a3e4a', [[4, 7], [7, 7]]);
        return g;
      },
    },
    {
      name: 'Enderman',
      make() {
        const g = noiseFill(['#161616', '#1d1d22', '#111114'], 3);
        paint(g, '#e079fa', [[1, 6], [3, 6], [8, 6], [10, 6]]);
        paint(g, '#cc00fa', [[2, 6], [9, 6]]);
        return g;
      },
    },
    {
      name: 'Zombie',
      make() {
        const g = noiseFill(['#5d8c48', '#4f7d3d', '#669854'], 5);
        paint(g, '#2f4a24', [[0, 0, 12, 2], [0, 2, 2, 1], [10, 2, 2, 1]]);
        paint(g, '#1a1f17', [[2, 5, 2, 1], [8, 5, 2, 1]]);
        paint(g, '#3d5f2f', [[4, 8, 4, 1], [5, 7, 2, 1]]);
        return g;
      },
    },
    {
      name: 'Skelett',
      make() {
        const g = noiseFill(['#c9c9c9', '#bdbdbd', '#d4d4d4'], 9);
        paint(g, '#3a3a3a', [[2, 4, 3, 2], [7, 4, 3, 2], [5, 7, 2, 1], [2, 9, 8, 1]]);
        paint(g, '#c9c9c9', [[3, 9], [5, 9], [7, 9]]);
        return g;
      },
    },
    {
      name: 'Schleim',
      make() {
        const g = noiseFill(['#7ebf6e', '#76b766', '#86c776'], 13);
        paint(g, '#5d9e4d', [[2, 2, 8, 8]]);
        paint(g, '#7ebf6e', [[3, 3, 6, 6]]);
        paint(g, '#253b20', [[3, 4, 2, 2], [7, 4, 2, 2], [6, 7]]);
        for (const [x, y] of [[0, 0], [11, 0], [0, 11], [11, 11]]) g[y][x] = null;
        return g;
      },
    },
  ];

  const pixelsFromSvg = (svg) =>
    [...svg.matchAll(/<rect x="(\d+)" y="(\d+)" width="1" height="1" fill="(#[0-9a-f]{6})"\/>/gi)].map((m) => ({ x: +m[1], y: +m[2], color: m[3] }));
  const toSvg = (list) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" shape-rendering="crispEdges">${list.map((p) => `<rect x="${p.x}" y="${p.y}" width="1" height="1" fill="${p.color}"/>`).join('')}</svg>`;
  const svgUrl = (list) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(toSvg(list))}`;

  let penguin = [];
  fetch('logo.svg').then((r) => r.text()).then((svg) => { penguin = pixelsFromSvg(svg); }).catch(() => {});
  // Reihenfolge: Pinguin → zufällige Figuren ohne Wiederholung → wieder Pinguin …
  let current = { name: 'Pinguin', pixels: null };
  let queue = [];
  function nextFigure() {
    if (!queue.length) queue = [...FIGURES].sort(() => Math.random() - 0.5).concat([{ name: 'Pinguin', penguin: true }]);
    const f = queue.shift();
    return { name: f.name, pixels: f.penguin ? penguin : toList(f.make()) };
  }

  function drawBlock(ctx, x, y, size, color, rot, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x + size / 2, y + size / 2);
    ctx.rotate(rot);
    const h = size / 2;
    ctx.fillStyle = color;
    ctx.fillRect(-h, -h, size, size);
    const e = Math.max(1, size / 7);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(-h, -h, size, e);
    ctx.fillRect(-h, -h, e, size);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(-h, h - e, size, e);
    ctx.fillRect(h - e, -h, e, size);
    ctx.restore();
  }
  const easeOutBack = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

  let busy = false;
  btn.addEventListener('click', () => {
    if (busy || !penguin.length) return;
    busy = true;
    const from = current.pixels || penguin;
    const to = nextFigure();
    if (reduced) { finish(to); return; }

    // Leinwand über dem Logo, groß genug für herumfliegende Blöcke
    const r = img.getBoundingClientRect();
    const S = r.width / 12;
    const pad = r.width * 1.6;
    const W = r.width + pad * 2, H = r.height + pad * 2;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const canvas = document.createElement('canvas');
    canvas.className = 'morph-canvas';
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    Object.assign(canvas.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${W}px`, height: `${H}px` });
    document.body.append(canvas);
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    img.style.visibility = 'hidden';
    tag.classList.remove('show');

    const ox = pad, oy = pad; // Position des 12×12-Rasters in der Leinwand
    const cx = ox + r.width / 2, cy = oy + r.height / 2;
    const rand = Math.random;
    // Alte Figur: Blöcke fliegen vom Mittelpunkt weg und fallen
    const out = from.map((p) => {
      const x = ox + p.x * S, y = oy + p.y * S;
      const a = Math.atan2(y + S / 2 - cy, x + S / 2 - cx) + (rand() - 0.5) * 0.8;
      const v = 220 + rand() * 380;
      return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 260, rot: 0, vr: (rand() - 0.5) * 14, color: p.color };
    });
    // Neue Figur: Blöcke kommen von außen, von unten nach oben, mit Überschwinger
    const inn = to.pixels.map((p) => {
      const a = rand() * Math.PI * 2;
      const d = pad * (0.7 + rand() * 0.3);
      return {
        tx: ox + p.x * S, ty: oy + p.y * S, sx: cx + Math.cos(a) * d, sy: cy + Math.sin(a) * d,
        srot: (rand() - 0.5) * 10, delay: 0.45 + ((11 - p.y) / 11) * 0.55 + rand() * 0.2, color: p.color, landed: false,
      };
    });
    const dust = [];
    const runes = [];
    const start = performance.now();
    let last = start;

    function frame(now) {
      const t = (now - start) / 1000;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, W, H);

      // Kurzer Lichtblitz beim Zerplatzen
      if (t < 0.35) {
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r.width);
        g.addColorStop(0, `rgba(179, 136, 255, ${0.5 * (1 - t / 0.35)})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
      for (const b of out) {
        b.vy += 1500 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.rot += b.vr * dt;
        const alpha = Math.max(0, 1 - t * 1.1);
        if (alpha > 0) drawBlock(ctx, b.x, b.y, S, b.color, b.rot, alpha);
      }
      // Zaubertisch-Runen saugen sich zur Mitte, während die neue Figur entsteht
      if (t > 0.3 && t < 1.3 && rand() < 0.5) {
        const a = rand() * Math.PI * 2, d = pad * (0.6 + rand() * 0.4);
        runes.push({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, life: 0 });
      }
      for (let i = runes.length - 1; i >= 0; i--) {
        const q = runes[i];
        q.life += dt;
        const dx = cx - q.x, dy = cy - q.y, d = Math.hypot(dx, dy);
        if (d < S * 2 || q.life > 1.2) { runes.splice(i, 1); continue; }
        const sp = 140 + q.life * 400;
        q.x += (dx / d) * sp * dt + (-dy / d) * 60 * dt; q.y += (dy / d) * sp * dt + (dx / d) * 60 * dt;
        ctx.globalAlpha = Math.min(1, q.life * 4) * Math.min(1, d / (S * 5));
        ctx.fillStyle = i % 3 ? '#c9b3ff' : '#ffffff';
        const z = Math.max(1.5, S * 0.18);
        ctx.fillRect(q.x, q.y, z, z * 2.5);
        ctx.fillRect(q.x + z * 1.5, q.y + z, z, z * 1.5);
      }
      ctx.globalAlpha = 1;

      let allDone = true;
      for (const v of inn) {
        const k = Math.min(1, Math.max(0, (t - v.delay) / 0.5));
        if (k < 1) allDone = false;
        if (k <= 0) continue;
        const e = easeOutBack(k);
        const x = v.sx + (v.tx - v.sx) * e, y = v.sy + (v.ty - v.sy) * e;
        if (k >= 1 && !v.landed) {
          v.landed = true;
          if (rand() < 0.35) dust.push({ x: v.tx + S / 2, y: v.ty + S / 2, vx: (rand() - 0.5) * 120, vy: (rand() - 0.5) * 120, life: 0, color: v.color });
        }
        drawBlock(ctx, x, y, S * (0.4 + 0.6 * Math.min(1, k * 1.6)), v.color, v.srot * (1 - k) ** 3, Math.min(1, k * 3));
      }
      for (let i = dust.length - 1; i >= 0; i--) {
        const p = dust[i];
        p.life += dt;
        if (p.life > 0.5) { dust.splice(i, 1); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        ctx.globalAlpha = 1 - p.life / 0.5;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, S * 0.3, S * 0.3);
      }
      ctx.globalAlpha = 1;

      // Grüne Schockwelle, sobald die Figur steht
      const landedAt = Math.max(...inn.map((v) => v.delay)) + 0.5;
      const sw = t - landedAt;
      if (sw > 0 && sw < 0.6) {
        ctx.strokeStyle = `rgba(124, 201, 79, ${1 - sw / 0.6})`;
        ctx.lineWidth = S * 0.5 * (1 - sw / 0.6);
        const s = r.width / 2 + sw * pad * 1.4;
        ctx.strokeRect(cx - s, cy - s, s * 2, s * 2);
      }
      if (allDone && sw >= 0.6 && !dust.length) {
        canvas.remove();
        finish(to);
        return;
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });

  function finish(to) {
    current = to;
    img.src = to.name === 'Pinguin' ? 'logo.svg' : svgUrl(to.pixels);
    img.style.visibility = '';
    btn.setAttribute('aria-label', `${to.name} – klicken für die nächste Figur`);
    // Namensschild wie über Spielern im Spiel
    tag.textContent = to.name;
    tag.classList.remove('show');
    void tag.offsetWidth;
    tag.classList.add('show');
    busy = false;
  }
})();
