// Intro-Animation beim ersten Aufruf der Seite (einmal pro Browser-Sitzung):
// Verzauberungs-Glyphen strömen zusammen, der Pinguin baut sich Block für Block auf,
// der Titel fällt herein, eine XP-Leiste zeigt das Laden – dann zerfällt alles in Blöcke.
// Überspringen: Klick, Tippen oder beliebige Taste. Bei Wechsel der Reiter erscheint sie nicht.
const Intro = (() => {
  const root = document.getElementById('intro');
  const done = () => {
    document.documentElement.classList.remove('intro-on');
    root?.remove();
    try { sessionStorage.setItem('intro-seen', '1'); } catch {}
  };
  if (!root || !document.documentElement.classList.contains('intro-on')) {
    root?.remove();
    return { ready() {} };
  }

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = root.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const xpFill = root.querySelector('.intro-xp i');
  const xpText = root.querySelector('.intro-status');
  let W = 0, H = 0, S = 0, cx = 0, cy = 0;
  let dataReady = false, exitAt = null, finished = false, prompted = false;
  let voxels = [];
  const glyphs = [];
  const dust = [];
  const runes = []; // dauerhafte Zaubertisch-Runen, die zum Pinguin schweben
  const sparks = []; // funkelnde Teilchen, die um den Pinguin kreisen
  let tiles = [];
  // Runen wie beim Zaubertisch – als eigene 3×5-Pixelmuster, damit keine Schrift fehlen kann
  const GLYPHS = Array.from({ length: 24 }, () => {
    const bits = [];
    for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) if (Math.random() < 0.45 || (x === 1 && y % 2 === 0)) bits.push([x, y]);
    return bits;
  });
  const TILE = 56;

  // ---------- Pinguin-Pixel aus dem Logo lesen ----------
  const pixels = fetch('logo.svg').then((r) => r.text()).then((svg) =>
    [...svg.matchAll(/<rect x="(\d+)" y="(\d+)" width="1" height="1" fill="(#[0-9a-f]{6})"\/>/gi)].map((m) => ({ x: +m[1], y: +m[2], color: m[3] })),
  ).catch(() => []);

  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const c = (v) => Math.max(0, Math.min(255, Math.round(v * f)));
    return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
  }

  function layout() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    S = Math.max(9, Math.min(W, H) * 0.028); // Größe eines Pinguin-Blocks
    cx = W / 2;
    cy = H * 0.4;
    // Hintergrund aus dunklen Blöcken, die am Ende herunterfallen
    tiles = [];
    for (let y = 0; y < H; y += TILE) for (let x = 0; x < W; x += TILE) {
      const d = Math.hypot(x + TILE / 2 - cx, y + TILE / 2 - cy);
      tiles.push({ x, y, ox: 0, oy: 0, vx: 0, vy: 0, r: 0, vr: 0, delay: d / Math.hypot(W, H) * 0.55 + Math.random() * 0.12, shade: 0.9 + Math.random() * 0.2 });
    }
    for (const v of voxels) { v.tx = cx + (v.px - 6) * S; v.ty = cy + (v.py - 6) * S; }
  }

  const easeOutBack = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
  const easeOut = (t) => 1 - (1 - t) ** 3;

  function drawBlock(x, y, size, color, rot = 0, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x + size / 2, y + size / 2);
    ctx.rotate(rot);
    const h = size / 2;
    ctx.fillStyle = color;
    ctx.fillRect(-h, -h, size, size);
    // Kanten wie bei einem Minecraft-Block: oben/links hell, unten/rechts dunkel
    const e = Math.max(1, size / 7);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(-h, -h, size, e);
    ctx.fillRect(-h, -h, e, size);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(-h, h - e, size, e);
    ctx.fillRect(h - e, -h, e, size);
    ctx.restore();
  }

  // ---------- Hauptschleife ----------
  let start = null, last = 0;
  function frame(now) {
    if (finished) return;
    requestAnimationFrame(frame);
    if (start === null) start = now;
    const t = (now - start) / 1000;
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    ctx.clearRect(0, 0, W, H);

    const assembled = reduced ? 0 : 1.9;
    // Kein automatisches Ende: sobald alles steht, wartet das Intro auf einen Klick
    if (!prompted && exitAt === null && dataReady && t > assembled + 1.2) { prompted = true; root.classList.add('ready'); }
    const ex = exitAt === null ? -1 : t - exitAt;

    // Hintergrund-Blöcke (fallen beim Abgang nacheinander weg)
    for (const b of tiles) {
      if (ex > b.delay) {
        if (!b.vy) { b.vy = -120 - Math.random() * 160; b.vx = (b.x + TILE / 2 - cx) * (0.6 + Math.random()); b.vr = (Math.random() - 0.5) * 8; }
        b.vy += 2200 * dt; b.ox += b.vx * dt; b.oy += b.vy * dt; b.r += b.vr * dt;
        if (b.oy > H + TILE) continue;
      }
      ctx.save();
      ctx.translate(b.x + b.ox + TILE / 2, b.y + b.oy + TILE / 2);
      ctx.rotate(b.r);
      ctx.fillStyle = shade('#12151a', b.shade);
      ctx.fillRect(-TILE / 2, -TILE / 2, TILE, TILE);
      ctx.strokeStyle = 'rgba(255,255,255,0.035)';
      ctx.strokeRect(-TILE / 2 + 0.5, -TILE / 2 + 0.5, TILE - 1, TILE - 1);
      ctx.restore();
    }

    // Leuchten hinter dem Pinguin
    const glow = exitAt === null ? Math.min(1, t / 1.2) * (0.8 + Math.sin(t * 3) * 0.2) : Math.max(0, 1 - ex * 2);
    if (glow > 0) {
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, S * 11);
      g.addColorStop(0, `rgba(124, 201, 79, ${0.32 * glow})`);
      g.addColorStop(0.5, `rgba(179, 136, 255, ${0.12 * glow})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // Verzauberungs-Glyphen strömen zum Pinguin
    if (exitAt === null && !reduced && t < assembled + 0.6) {
      if (Math.random() < 0.8) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.min(W, H) * (0.35 + Math.random() * 0.25);
        glyphs.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, life: 0, bits: GLYPHS[Math.floor(Math.random() * GLYPHS.length)] });
      }
    }
    const gp = Math.max(2, S * 0.22);
    for (let i = glyphs.length - 1; i >= 0; i--) {
      const gl = glyphs[i];
      gl.life += dt;
      const dx = cx - gl.x, dy = cy - gl.y, d = Math.hypot(dx, dy);
      // Spiralbewegung nach innen
      const speed = 120 + gl.life * 420;
      gl.x += (dx / d) * speed * dt + (-dy / d) * 90 * dt;
      gl.y += (dy / d) * speed * dt + (dx / d) * 90 * dt;
      if (d < S * 4 || gl.life > 2.5) { glyphs.splice(i, 1); continue; }
      ctx.globalAlpha = Math.min(1, gl.life * 3) * Math.min(1, d / (S * 8)) * (exitAt === null ? 1 : Math.max(0, 1 - ex * 3));
      ctx.fillStyle = i % 3 ? '#c9b3ff' : '#ffffff';
      for (const [bx, by] of gl.bits) ctx.fillRect(Math.round(gl.x + bx * gp), Math.round(gl.y + by * gp), Math.ceil(gp), Math.ceil(gp));
    }
    ctx.globalAlpha = 1;

    // ---------- Zaubertisch-Effekt, solange auf den Klick gewartet wird ----------
    // Wie beim Verzauberungstisch: Runen lösen sich aus einem Ring „Bücherregale“,
    // steigen kurz auf und gleiten dann im Bogen in den Pinguin hinein.
    const idle = exitAt === null && t > assembled + 0.2;
    const R = Math.min(W, H);
    if (idle && Math.random() < (reduced ? 0.03 : 0.14)) {
      const a = Math.random() * Math.PI * 2;
      const r = R * (0.26 + Math.random() * 0.18);
      const x0 = cx + Math.cos(a) * r, y0 = cy + Math.sin(a) * r * 0.75;
      runes.push({
        x0, y0,
        x1: x0 + (cx - x0) * 0.25 + (Math.random() - 0.5) * S * 4, y1: y0 - R * (0.12 + Math.random() * 0.12), // Bogen nach oben
        x2: cx + Math.cos(a) * S * 5, y2: cy + Math.sin(a) * S * 4,
        life: 0, dur: 1.6 + Math.random() * 1.2,
        bits: GLYPHS[Math.floor(Math.random() * GLYPHS.length)],
        color: Math.random() < 0.35 ? '#ffffff' : Math.random() < 0.5 ? '#d9c8ff' : '#a98bff',
        size: Math.max(1.5, S * (0.11 + Math.random() * 0.06)),
      });
    }
    ctx.globalCompositeOperation = 'source-over';
    for (let i = runes.length - 1; i >= 0; i--) {
      const r = runes[i];
      if (ex >= 0) {
        // Beim Klick fliegen die Runen nach außen weg
        if (r.vx === undefined) { const d = Math.hypot(r.x - cx, r.y - cy) || 1; r.vx = (r.x - cx) / d * (500 + Math.random() * 500); r.vy = (r.y - cy) / d * (500 + Math.random() * 500); }
        r.x += r.vx * dt; r.y += r.vy * dt;
        r.alpha = Math.max(0, 1 - ex * 2.2);
      } else {
        r.life += dt;
        const k = r.life / r.dur;
        if (k >= 1) { runes.splice(i, 1); continue; }
        const e = k * k * (3 - 2 * k); // sanft anfahren und abbremsen
        const u = 1 - e;
        r.x = u * u * r.x0 + 2 * u * e * r.x1 + e * e * r.x2;
        r.y = u * u * r.y0 + 2 * u * e * r.y1 + e * e * r.y2 + Math.sin(r.life * 4 + i) * S * 0.15;
        r.alpha = Math.min(1, k * 4) * Math.min(1, (1 - k) * 2.2) * (0.7 + Math.sin(r.life * 9 + i) * 0.3);
      }
      if (r.alpha <= 0) { if (ex >= 0) runes.splice(i, 1); continue; }
      ctx.globalAlpha = r.alpha;
      ctx.fillStyle = r.color;
      for (const [bx, by] of r.bits) ctx.fillRect(Math.round(r.x + bx * r.size), Math.round(r.y + by * r.size), Math.ceil(r.size), Math.ceil(r.size));
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;

    // Funkelnde Teilchen kreisen um den Pinguin und steigen langsam auf.
    // Hier nur bewegen und die hintere Hälfte zeichnen – die vordere kommt nach dem Pinguin.
    if (idle && Math.random() < (reduced ? 0.02 : 0.12)) {
      sparks.push({
        a: Math.random() * Math.PI * 2, r: S * (8 + Math.random() * 4), w: (Math.random() < 0.5 ? -1 : 1) * (0.6 + Math.random() * 0.9),
        cy: cy + (Math.random() - 0.2) * S * 7, vy: -S * (0.6 + Math.random() * 1.2), life: 0, dur: 2.2 + Math.random() * 1.8,
        size: S * (0.1 + Math.random() * 0.08), color: Math.random() < 0.35 ? '#e7dcff' : Math.random() < 0.6 ? '#b388ff' : '#9cf36a',
      });
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      if (ex >= 0) {
        p.r += (900 + p.r * 2) * dt; p.a += p.w * dt;
        p.alpha = Math.max(0, 1 - ex * 2);
        if (p.alpha <= 0) { sparks.splice(i, 1); continue; }
      } else {
        p.life += dt;
        if (p.life > p.dur) { sparks.splice(i, 1); continue; }
        p.a += p.w * dt; p.cy += p.vy * dt;
        const k = p.life / p.dur;
        p.alpha = Math.min(1, k * 4) * Math.min(1, (1 - k) * 2.5) * (0.55 + Math.abs(Math.sin(p.life * 7 + i)) * 0.45);
      }
      p.x = cx + Math.cos(p.a) * p.r;
      p.y = p.cy + Math.sin(p.a) * p.r * 0.28; // flache Umlaufbahn wirkt räumlich
    }
    drawSparks(false);

    // Pinguin-Blöcke fliegen ein und landen mit Staub
    const bob = exitAt === null && t > assembled ? Math.sin((t - assembled) * 3) * S * 0.25 : 0;
    for (const v of voxels) {
      if (ex >= 0) {
        v.vy += 1800 * dt; v.x += v.vx * dt; v.y += v.vy * dt; v.rot += v.vr * dt;
        drawBlock(v.x, v.y, S, v.color, v.rot, Math.max(0, 1 - ex * 0.9));
        continue;
      }
      const k = reduced ? 1 : Math.min(1, Math.max(0, (t - v.delay) / 0.6));
      if (k <= 0) continue;
      const e = easeOutBack(k);
      v.x = v.sx + (v.tx - v.sx) * e;
      v.y = v.sy + (v.ty - v.sy) * e + bob;
      v.rot = v.srot * (1 - easeOut(k));
      if (k >= 1 && !v.landed) {
        v.landed = true;
        for (let i = 0; i < 2; i++) dust.push({ x: v.tx + S / 2, y: v.ty + S / 2, vx: (Math.random() - 0.5) * 160, vy: (Math.random() - 0.5) * 160, life: 0, color: v.color });
      }
      drawBlock(v.x, v.y, S * (0.4 + 0.6 * Math.min(1, k * 1.6)), v.color, v.rot, Math.min(1, k * 3));
    }
    for (let i = dust.length - 1; i >= 0; i--) {
      const p = dust[i];
      p.life += dt;
      if (p.life > 0.6) { dust.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.globalAlpha = 1 - p.life / 0.6;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, S * 0.3, S * 0.3);
    }
    ctx.globalAlpha = 1;

    drawSparks(true);

    // Schockwelle, sobald der Pinguin steht
    const sw = t - assembled;
    if (!reduced && sw > 0 && sw < 0.8 && exitAt === null) {
      ctx.strokeStyle = `rgba(124, 201, 79, ${1 - sw / 0.8})`;
      ctx.lineWidth = S * 0.5 * (1 - sw / 0.8);
      ctx.strokeRect(cx - sw * W * 0.6, cy - sw * W * 0.6, sw * W * 1.2, sw * W * 1.2);
    }

    // XP-Leiste füllt sich mit dem Laden der Daten
    const target = dataReady ? 1 : Math.min(0.85, t / 2.6);
    progress += (target - progress) * Math.min(1, dt * 6);
    xpFill.style.width = `${(progress * 100).toFixed(1)}%`;

    if (ex > 1.4) finish();
  }
  let progress = 0;

  // Kleines Pixel-Kreuz wie ein Minecraft-Funken; front = vordere Hälfte der Umlaufbahn
  function drawSparks(front) {
    ctx.globalCompositeOperation = 'lighter';
    for (const p of sparks) {
      if ((Math.sin(p.a) > 0) !== front) continue;
      const z = Math.ceil(p.size);
      ctx.globalAlpha = p.alpha * (front ? 1 : 0.6);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x - z / 2), Math.round(p.y - z * 1.5), z, z * 3);
      ctx.fillRect(Math.round(p.x - z * 1.5), Math.round(p.y - z / 2), z * 3, z);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  function startExit(t) {
    if (exitAt !== null) return;
    exitAt = t;
    root.classList.add('leaving');
    xpText.textContent = 'Willkommen!';
    // Pinguin-Blöcke fliegen in alle Richtungen auseinander
    for (const v of voxels) {
      if (!v.landed) { v.x = v.tx; v.y = v.ty; }
      const dx = v.x - cx, dy = v.y - cy;
      v.vx = dx * 4 + (Math.random() - 0.5) * 300;
      v.vy = dy * 4 - 400 - Math.random() * 300;
      v.vr = (Math.random() - 0.5) * 12;
    }
    root.style.pointerEvents = 'none';
  }

  function finish() {
    if (finished) return;
    finished = true;
    done();
  }

  // Überspringen
  const skip = () => {
    if (exitAt === null && start !== null) startExit((performance.now() - start) / 1000);
  };
  root.addEventListener('pointerdown', skip);
  addEventListener('keydown', skip, { once: true });
  addEventListener('resize', layout);

  pixels.then((list) => {
    const rand = Math.random;
    voxels = list.map((p) => {
      const a = rand() * Math.PI * 2;
      const r = Math.max(innerWidth, innerHeight) * (0.6 + rand() * 0.4);
      return {
        px: p.x, py: p.y, color: p.color,
        sx: innerWidth / 2 + Math.cos(a) * r, sy: innerHeight * 0.4 + Math.sin(a) * r,
        srot: (rand() - 0.5) * 10,
        // Von unten nach oben aufbauen
        delay: 0.15 + ((11 - p.y) / 11) * 0.8 + rand() * 0.3,
        x: 0, y: 0, rot: 0, landed: false,
      };
    });
    layout();
    requestAnimationFrame(frame);
  });
  layout();

  return {
    // Wird von app.js aufgerufen, sobald die Statistiken geladen sind
    ready() {
      dataReady = true;
      if (exitAt === null) xpText.textContent = 'Welt geladen';
    },
  };
})();
