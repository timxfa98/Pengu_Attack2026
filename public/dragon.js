// Easter Egg: Ab und zu fliegt der Enderdrache quer über den Bildschirm – Klick auf ihn lässt ihn umdrehen.
// 3D-Modell nur mit CSS (wie die Spielermodelle in skin3d.js): Quader mit den Maßen des Drachenmodells aus
// Minecraft und der Original-Textur. Größe ≈ Jahreszahl „2026“ auf der Übersicht.
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const TEXDIR = 'https://cdn.jsdelivr.net/gh/InventivetalentDev/minecraft-assets@1.21.4/assets/minecraft/textures/entity/enderdragon/';
  const SKIN = `${TEXDIR}dragon.png`, EYES = `${TEXDIR}dragon_eyes.png`;
  for (const src of [SKIN, EYES]) new Image().src = src; // vorladen, damit er beim ersten Flug nicht leer ist

  const mk = (cls, kids = []) => { const d = document.createElement('div'); d.className = cls; d.append(...kids); return d; };

  // ---------- Bausteine ----------
  // Modell-Koordinaten wie in Minecraft: x seitlich, y nach unten, z nach hinten (Kopf bei -z).
  // In CSS zeigt +z zum Betrachter, deshalb wird z gespiegelt.
  function box(u, [x, y, z], [w, h, d], [U, V], { mirror = false, eyes = false } = {}) {
    const size = `${256 * u}px ${256 * u}px`;
    const faces = [];
    const face = (fx, fy, fw, fh, tf) => {
      if (fw <= 0 || fh <= 0) return;
      const f = mk('df');
      const pos = `${-fx * u}px ${-fy * u}px`;
      f.style.cssText = `${eyes ? `background-image:url("${EYES}"),url("${SKIN}");background-size:${size},${size};background-position:${pos},${pos}`
        : `background-image:url("${SKIN}");background-size:${size};background-position:${pos}`};width:${fw * u}px;height:${fh * u}px;margin:${(-fh * u) / 2}px 0 0 ${(-fw * u) / 2}px;transform:${tf}`;
      faces.push(f);
    };
    const hx = (w * u) / 2, hy = (h * u) / 2, hz = (d * u) / 2;
    if (h === 0) {
      face(U + d, V, w, d, 'rotateX(90deg)'); // Flughaut: eine Fläche, von beiden Seiten sichtbar
    } else {
      // Anordnung in der Textur wie bei jedem Minecraft-Quader: oben/unten in der ersten Reihe, darunter die Seiten
      face(U + d, V + d, w, h, `translateZ(${hz}px)`);
      face(U + 2 * d + w, V + d, w, h, `rotateY(180deg) translateZ(${hz}px)`);
      face(U, V + d, d, h, `rotateY(-90deg) translateZ(${hx}px)`);
      face(U + d + w, V + d, d, h, `rotateY(90deg) translateZ(${hx}px)`);
      face(U + d, V, w, d, `rotateX(90deg) translateZ(${hy}px)`);
      face(U + d + w, V, w, d, `rotateX(-90deg) translateZ(${hy}px)`);
    }
    const c = mk('dc', faces);
    c.style.transform = `translate3d(${(x + w / 2) * u}px,${(y + h / 2) * u}px,${-(z + d / 2) * u}px)${mirror ? ' scaleX(-1)' : ''}`;
    return c;
  }
  // Gelenk: Drehpunkt und Drehung in Minecraft-Reihenfolge (z, y, x), Vorzeichen auf CSS umgerechnet
  const pose = (p, u, [x, y, z], [rx, ry, rz] = [0, 0, 0]) => {
    p.style.transform = `translate3d(${x * u}px,${y * u}px,${-z * u}px) rotateZ(${rz}rad) rotateY(${-ry}rad) rotateX(${-rx}rad)`;
  };

  // ---------- Das Modell (Maße und Textur-Koordinaten wie im Spiel) ----------
  function build(u) {
    const B = (p, s, uv, o) => box(u, p, s, uv, o);
    const P = (kids) => mk('dp', kids);
    const body = P([
      B([-12, 0, -16], [24, 24, 64], [0, 0]),
      B([-1, -6, -10], [2, 6, 12], [220, 53]), // Rückenplatten
      B([-1, -6, 10], [2, 6, 12], [220, 53]),
      B([-1, -6, 30], [2, 6, 12], [220, 53]),
    ]);
    pose(body, u, [0, 4, 8]);
    const seg = () => P([B([-5, -5, -5], [10, 10, 10], [192, 104]), B([-1, -9, -3], [2, 4, 6], [48, 0])]);
    const neck = Array.from({ length: 5 }, seg);
    const tail = Array.from({ length: 12 }, seg);
    const jaw = P([B([-6, 0, -16], [12, 4, 16], [176, 65], { eyes: true })]);
    const head = P([
      B([-6, -1, -24], [12, 5, 16], [176, 44], { eyes: true }), // Oberkiefer
      B([-8, -8, -10], [16, 16, 16], [112, 30], { eyes: true }), // Kopf mit leuchtenden Augen
      B([-5, -12, -4], [2, 4, 6], [0, 0], { mirror: true }), // Hörner
      B([3, -12, -4], [2, 4, 6], [0, 0], { mirror: true }),
      B([-5, -3, -22], [2, 2, 4], [112, 0], { mirror: true }), // Nüstern
      B([3, -3, -22], [2, 2, 4], [112, 0], { mirror: true }),
      jaw,
    ]);
    // Flügel: Knochen + Flughaut, außen ein zweites Glied (s = 1 links, -1 rechts)
    const wing = (s) => {
      const m = s > 0, x0 = s > 0 ? 0 : -56;
      const tip = P([B([x0, -2, -2], [56, 4, 4], [112, 136], { mirror: m }), B([x0, 0, 2], [56, 0, 56], [-56, 144], { mirror: m })]);
      const w = P([B([x0, -4, -4], [56, 8, 8], [112, 88], { mirror: m }), B([x0, 0, 2], [56, 0, 56], [-56, 88], { mirror: m }), tip]);
      pose(tip, u, [56 * s, 0, 0]);
      return { w, tip, s };
    };
    const wings = [wing(1), wing(-1)];
    // Arme (Vorderbeine) und Hinterbeine im Flug nach hinten an den Körper angelegt – Haltung wie im Spiel.
    // Winkel = Drehung gegenüber dem übergeordneten Glied (Bogenmaß, positiv = nach hinten)
    const ARM = { up: 1.3, low: -0.5, claw: 0.75 }; // Ober- und Unterarm nach hinten, Krallen hängen kurz nach unten
    const LEG = { up: 1.0, low: 0.5, foot: 0.75 }; // Ober- und Unterschenkel nach hinten, Füße schräg nach hinten unten
    const legs = [];
    for (const s of [1, -1]) {
      let foot = P([B([-4, 0, -12], [8, 4, 16], [144, 104])]); pose(foot, u, [0, 23, 0], [ARM.claw, 0, 0]);
      let tip = P([B([-3, -1, -3], [6, 24, 6], [226, 138]), foot]); pose(tip, u, [0, 20, -1], [ARM.low, 0, 0]);
      let leg = P([B([-4, -4, -4], [8, 24, 8], [112, 104]), tip]); pose(leg, u, [12 * s, 20, 2], [ARM.up, 0, 0]);
      legs.push(leg);
      foot = P([B([-9, 0, -20], [18, 6, 24], [112, 0])]); pose(foot, u, [0, 31, 4], [LEG.foot, 0, 0]);
      tip = P([B([-6, -2, 0], [12, 32, 12], [196, 0]), foot]); pose(tip, u, [0, 32, -4], [LEG.low, 0, 0]);
      leg = P([B([-8, -4, -8], [16, 32, 16], [0, 0]), tip]); pose(leg, u, [16 * s, 16, 42], [LEG.up, 0, 0]);
      legs.push(leg);
    }
    const model = mk('dm', [body, ...neck, head, ...tail, ...wings.map((w) => w.w), ...legs]);
    return { model, neck, tail, head, jaw, wings };
  }

  // Bewegung eines Moments t (Sekunden): Flügelschlag wie im Spiel, Hals und Schwanz schlängeln leicht
  function animate(m, u, t) {
    const f = (t / 1.5) * Math.PI * 2;
    for (const { w, tip, s } of m.wings) {
      pose(w, u, [12 * s, 5, 2], [0.125 - Math.cos(f) * 0.2, -0.25 * s, -(Math.sin(f) + 0.125) * 0.8 * s]);
      pose(tip, u, [56 * s, 0, 0], [0, 0, (Math.sin(f + 2) + 0.5) * 0.75 * s]);
    }
    let x = 0, y = 20, z = -12;
    m.neck.forEach((n, i) => {
      const rx = Math.cos(i * 0.45 + f) * 0.15, ry = Math.sin(t * 0.7 + i * 0.4) * 0.06;
      pose(n, u, [x, y, z], [rx, ry, 0]);
      y += Math.sin(rx) * 10; z -= Math.cos(ry) * Math.cos(rx) * 10; x -= Math.sin(ry) * Math.cos(rx) * 10;
    });
    pose(m.head, u, [x, y, z], [Math.cos(5 * 0.45 + f) * 0.12, Math.sin(t * 0.7 + 2) * 0.08, 0]);
    pose(m.jaw, u, [0, 4, -8], [(Math.sin(f) + 1) * 0.12, 0, 0]);
    x = 0; y = 10; z = 60;
    let rx = 0;
    m.tail.forEach((n, k) => {
      rx += Math.sin(k * 0.45 + f) * 0.04 - 0.025; // leicht nach oben geschwungen
      const ry = Math.sin(t * 0.9 + k * 0.35) * 0.05;
      pose(n, u, [x, y, z], [rx, Math.PI + ry, 0]);
      y += Math.sin(rx) * 10; z += Math.cos(ry) * Math.cos(rx) * 10; x += Math.sin(ry) * Math.cos(rx) * 10;
    });
    return f;
  }

  // ---------- Größe: etwa so breit wie die Jahreszahl „2026“ ----------
  let yearW = 0;
  function yearWidth() {
    const span = document.querySelector('.hero h1 span');
    const w = span && span.getBoundingClientRect().width;
    if (w) yearW = w;
    if (yearW) return yearW;
    const h1 = document.querySelector('.hero h1');
    const cs = h1 && getComputedStyle(h1);
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = cs ? `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}` : '700 64px monospace';
    return ctx.measureText('2026').width;
  }

  // ---------- Flugrouten ----------
  // Jede Route liefert die Höhe der Drachenmitte abhängig vom Fortschritt q (0 = Einflugseite, 1 = gegenüber).
  // Werte werden bei jedem Flug neu ausgewürfelt; H = Fensterhöhe.
  const rnd = (a, b) => a + Math.random() * (b - a);
  const ROUTES = {
    gerade: (H) => { const y = rnd(0.12, 0.8) * H, a = rnd(0.01, 0.03) * H; return (q) => y + a * Math.sin(q * 9); },
    welle: (H) => { const y = rnd(0.25, 0.65) * H, a = rnd(0.06, 0.12) * H, n = rnd(1, 2), ph = rnd(0, 6.3); return (q) => y + a * Math.sin(q * n * Math.PI * 2 + ph); },
    sinkflug: (H) => { const a = rnd(-0.15, 0.1) * H, b = rnd(0.55, 0.85) * H; return (q) => a + (b - a) * q; }, // schräg von oben herab
    steigflug: (H) => { const a = rnd(0.6, 0.9) * H, b = rnd(-0.15, 0.15) * H; return (q) => a + (b - a) * q; }, // von unten nach oben hinaus
    sturzflug: (H) => { const y = rnd(0.1, 0.3) * H, d = rnd(0.3, 0.45) * H, c = rnd(0.35, 0.65), w = rnd(0.12, 0.2); return (q) => y + d * Math.exp(-(((q - c) / w) ** 2)); },
    bogen: (H) => { const y = rnd(0.6, 0.85) * H, h = rnd(0.3, 0.45) * H; return (q) => y - h * Math.sin(Math.PI * Math.min(1, Math.max(0, q))); },
  };
  let lastRoute = '';

  // ---------- Flug ----------
  let flying = false;
  function fly(force) {
    if (flying) return;
    flying = true;
    const width = Math.max(130, yearWidth() * 1.2);
    const u = width / 250; // Modell ist von der Seite gesehen etwa 250 Einheiten breit
    const m = build(u);
    const el = mk('ender-dragon', [m.model]);
    el.setAttribute('aria-hidden', 'true');
    const box = 300 * u;
    el.style.width = el.style.height = `${box}px`;
    // Modell um seine Mitte drehen (Körpermitte liegt bei y≈16, z≈50)
    const center = `translate3d(0,${-16 * u}px,${50 * u}px)`;
    // Treffer-Klasse nach dem roten Aufleuchten wieder entfernen
    el.addEventListener('animationend', () => el.classList.remove('dragon-hit'));
    document.body.append(el);

    const VIEW = 65; // Grad: Kopf in Flugrichtung, leicht zum Betrachter gedreht (Dreiviertelansicht)
    const speed = rnd(130, 210);
    let dir = Math.random() < 0.5 ? 1 : -1; // zufällig von links oder rechts
    const fromRight = dir < 0;
    let x = dir > 0 ? -box : innerWidth;
    // Zufällige Route, aber nie zweimal hintereinander dieselbe
    const names = Object.keys(ROUTES).filter((n) => n !== lastRoute);
    const route = ROUTES[force] ? force : names[Math.floor(Math.random() * names.length)];
    lastRoute = route;
    const path = ROUTES[route](innerHeight);
    const span = innerWidth + box;
    const heightAt = (px) => { const s = (px + box) / span; return path(fromRight ? 1 - s : s); };
    let yaw = VIEW * dir, turn = null; // turn = { t0, from, to, vFrom }
    let v = speed * dir;
    const t0 = performance.now();
    let last = t0, lastP = 0;

    // Klick: umdrehen und kurz rot aufleuchten wie beim Treffer im Spiel
    el.addEventListener('click', () => {
      dir = -dir;
      turn = { t0: performance.now(), from: yaw, to: VIEW * dir, vFrom: v };
      el.classList.remove('dragon-hit'); void el.offsetWidth; el.classList.add('dragon-hit');
    });

    function frame(now) {
      const t = (now - t0) / 1000, dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (turn) {
        const p = Math.min(1, (now - turn.t0) / 900), e = p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
        yaw = turn.from + (turn.to - turn.from) * e;
        v = turn.vFrom + (speed * dir - turn.vFrom) * e;
        if (p >= 1) turn = null;
      }
      x += v * dt;
      const y = heightAt(x) - box / 2;
      const f = animate(m, u, t);
      // Leichtes Auf und Ab beim Flügelschlag, Nase folgt der Flugbahn
      let b = Math.sin(f - 1) + 1; b = (b * b + b * 2) * 0.05;
      // Körper an der Flugbahn ausrichten: beim Sinken Nase nach unten, beim Steigen nach oben
      const slope = (heightAt(x + 2) - heightAt(x - 2)) / 4;
      const roll = Math.max(-25, Math.min(25, (Math.atan(slope) * 180) / Math.PI));
      el.style.transform = `translate(${x}px, ${y}px) rotate(${roll}deg)`;
      m.model.style.transform = `rotateX(-22deg) rotateY(${yaw}deg) rotateX(${-b * 2}deg) translateY(${b * 16 * u}px) ${center}`;
      if (now - lastP > 110) {
        lastP = now;
        particle(x + box / 2 + (Math.random() - 0.5) * box * 0.4, y + box / 2 + (Math.random() - 0.2) * box * 0.2);
      }
      const gone = (v > 0 && x > innerWidth + 20) || (v < 0 && x < -box - 20) || t > 60;
      if (gone) { el.remove(); flying = false; return; }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  const PCOL = ['#cc00fa', '#e27bff', '#8a2be2', '#b388ff'];
  function particle(x, y) {
    const d = document.createElement('i');
    d.className = 'ender-p';
    const s = 2 + Math.random() * 4;
    Object.assign(d.style, { left: `${x}px`, top: `${y}px`, width: `${s}px`, height: `${s}px`, color: PCOL[Math.floor(Math.random() * PCOL.length)] });
    document.body.append(d);
    d.animate([
      { transform: 'translate(0,0)', opacity: 0.9 },
      { transform: `translate(${(Math.random() - 0.5) * 30}px, ${20 + Math.random() * 40}px)`, opacity: 0 },
    ], { duration: 900 + Math.random() * 700, easing: 'ease-out' }).onfinish = () => d.remove();
  }

  // ---------- Ab und zu auftauchen ----------
  const wait = (a, b) => (a + Math.random() * (b - a)) * 1000;
  function schedule(ms) {
    setTimeout(() => {
      const busy = document.hidden || document.documentElement.classList.contains('intro-on');
      if (!busy) fly();
      schedule(busy ? wait(15, 40) : wait(120, 300)); // danach alle 2–5 Minuten
    }, ms);
  }
  schedule(wait(30, 90)); // das erste Mal nach 30–90 Sekunden

  window.enderDrache = fly; // zum Ausprobieren in der Konsole, optional mit Routenname: enderDrache('sturzflug')
})();
