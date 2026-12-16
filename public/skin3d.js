// 3D-Spielermodell aus der Skin-Datei – nur mit CSS-3D, ohne WebGL, damit auch viele Modelle gleichzeitig laufen.
// Jedes Körperteil ist ein Quader aus sechs Flächen, die passenden Ausschnitte kommen direkt aus dem Skin.
// Langsame Laufanimation und leichtes Hin- und Herdrehen per CSS (siehe .skin3d in style.css).

const SKIN_URL = (name) => `https://mc-heads.net/skin/${encodeURIComponent(name)}`;
const skinInfo = new Map(); // Name -> Promise<{ url, slim, legacy }>

// Skin laden und Art bestimmen: altes 64×32-Format, schmale Arme (Alex) oder normale Arme (Steve)
function loadSkin(name) {
  if (skinInfo.has(name)) return skinInfo.get(name);
  const p = new Promise((resolve) => {
    const tryLoad = (url, fallback) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        let slim = false;
        let hat = true;
        const legacy = img.naturalHeight === 32;
        try {
          const c = document.createElement('canvas');
          c.width = img.naturalWidth; c.height = img.naturalHeight;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0);
          // Bei schmalen Armen ist die Rückseite des rechten Arms 1 Pixel weiter links – Pixel (54, 20) bleibt leer
          if (!legacy) slim = ctx.getImageData(54, 20, 1, 1).data[3] === 0;
          // Alte Skins haben oft eine komplett deckende Hut-Schicht (meist schwarz) – Minecraft blendet die dann aus
          const hatPx = ctx.getImageData(32, 0, 32, 16).data;
          let opaque = true;
          for (let i = 3; i < hatPx.length; i += 4) if (hatPx[i] < 128) { opaque = false; break; }
          if (opaque) hat = false;
        } catch {
          // ohne Pixelzugriff: normales Modell
        }
        resolve({ url, slim, legacy, hat });
      };
      img.onerror = () => (fallback ? tryLoad(fallback, null) : resolve({ url, slim: false, legacy: false }));
      img.src = url;
    };
    tryLoad(SKIN_URL(name), SKIN_URL('MHF_Steve'));
  });
  skinInfo.set(name, p);
  return p;
}

// Quader mit sechs Flächen. uv = Startpunkt im Skin, w/h/d = Breite/Höhe/Tiefe in Skin-Pixeln, u = Pixelgröße
function cuboid({ x, y, w, h, d, uv: [U, V], u, skin, cls = '', mirror = false, grow = 0 }) {
  const tex = (fx, fy, fw, fh) => [
    `background-image:url("${skin.url}")`,
    `background-size:${64 * u}px ${(skin.legacy ? 32 : 64) * u}px`,
    `background-position:${-fx * u}px ${-fy * u}px`,
    `width:${fw * u}px;height:${fh * u}px`,
  ].join(';');
  const face = (name, fx, fy, fw, fh, transform, left, top) => el('i', {
    class: `f ${name}`,
    style: `${tex(fx, fy, fw, fh)};left:${left * u}px;top:${top * u}px;transform:${transform}`,
  });
  const hz = (d / 2) * u, hx = (w / 2) * u, hy = (h / 2) * u;
  // Anordnung im Skin: oben/unten in der ersten Reihe, dann rechts, vorne, links, hinten
  const faces = [
    face('front', U + d, V + d, w, h, `translateZ(${hz}px)`, 0, 0),
    face('back', U + 2 * d + w, V + d, w, h, `rotateY(180deg) translateZ(${hz}px)`, 0, 0),
    face('right', U, V + d, d, h, `rotateY(-90deg) translateZ(${hx}px)`, (w - d) / 2, 0),
    face('left', U + d + w, V + d, d, h, `rotateY(90deg) translateZ(${hx}px)`, (w - d) / 2, 0),
    face('top', U + d, V, w, d, `rotateX(90deg) translateZ(${hy}px)`, 0, (h - d) / 2),
    face('bottom', U + d + w, V, w, d, `rotateX(-90deg) translateZ(${hy}px)`, 0, (h - d) / 2),
  ];
  const scale = grow ? ` scale3d(${(w + grow) / w}, ${(h + grow) / h}, ${(d + grow) / d})` : '';
  return el('div', {
    class: `cub ${cls}`,
    style: `left:${x * u}px;top:${y * u}px;width:${w * u}px;height:${h * u}px;transform:${mirror ? 'scaleX(-1)' : ''}${scale}`,
  }, faces);
}

// Fertiges Modell. u = Größe eines Skin-Pixels in px (Modell ist 16u breit und 32u hoch)
function skinModel(name, u = 6, { animate = true, ground = false } = {}) {
  const root = el('div', { class: `skin3d ${animate ? 'walking' : ''}`, style: `--u:${u}px;width:${16 * u}px;height:${32 * u}px`, 'aria-hidden': 'true' });
  loadSkin(name).then((skin) => {
    const aw = skin.slim ? 3 : 4;
    const pivot = { head: [8, 8], body: [8, 14], 'arm-r': [4 - aw / 2, 9.5], 'arm-l': [12 + aw / 2, 9.5], 'leg-r': [6, 20], 'leg-l': [10, 20] };
    const part = (cls, children) => el('div', { class: `limb ${cls}`, style: `transform-origin:${pivot[cls][0] * u}px ${pivot[cls][1] * u}px` }, children);
    const base = { u, skin };
    const modern = !skin.legacy;
    const model = el('div', { class: 'model' }, [
      // Boden, der unter der Figur nach hinten wegläuft – so wirkt es wie echtes Laufen
      ground ? el('div', { class: 'ground' }) : null,
      el('div', { class: 'bob' }, [
      // Kopf mit Hut-Schicht
      part('head', [cuboid({ ...base, x: 4, y: 0, w: 8, h: 8, d: 8, uv: [0, 0] }), skin.hat !== false ? cuboid({ ...base, x: 4, y: 0, w: 8, h: 8, d: 8, uv: [32, 0], grow: 1, cls: 'layer' }) : null]),
      // Körper mit Jacken-Schicht
      part('body', [cuboid({ ...base, x: 4, y: 8, w: 8, h: 12, d: 4, uv: [16, 16] }), modern ? cuboid({ ...base, x: 4, y: 8, w: 8, h: 12, d: 4, uv: [16, 32], grow: 0.5, cls: 'layer' }) : null]),
      // Arme (rechts = links im Bild, weil das Modell uns anschaut)
      part('arm-r', [cuboid({ ...base, x: 4 - aw, y: 8, w: aw, h: 12, d: 4, uv: [40, 16] }), modern ? cuboid({ ...base, x: 4 - aw, y: 8, w: aw, h: 12, d: 4, uv: [40, 32], grow: 0.5, cls: 'layer' }) : null]),
      part('arm-l', [
        modern ? cuboid({ ...base, x: 12, y: 8, w: aw, h: 12, d: 4, uv: [32, 48] }) : cuboid({ ...base, x: 12, y: 8, w: aw, h: 12, d: 4, uv: [40, 16], mirror: true }),
        modern ? cuboid({ ...base, x: 12, y: 8, w: aw, h: 12, d: 4, uv: [48, 48], grow: 0.5, cls: 'layer' }) : null,
      ]),
      // Beine
      part('leg-r', [cuboid({ ...base, x: 4, y: 17.5, w: 4, h: 3, d: 3.6, uv: [0, 16], cls: 'hip' }), cuboid({ ...base, x: 4, y: 20, w: 4, h: 12, d: 4, uv: [0, 16] }), modern ? cuboid({ ...base, x: 4, y: 20, w: 4, h: 12, d: 4, uv: [0, 32], grow: 0.5, cls: 'layer' }) : null]),
      part('leg-l', [
        cuboid({ ...base, x: 8, y: 17.5, w: 4, h: 3, d: 3.6, uv: modern ? [16, 48] : [0, 16], cls: 'hip' }),
        modern ? cuboid({ ...base, x: 8, y: 20, w: 4, h: 12, d: 4, uv: [16, 48] }) : cuboid({ ...base, x: 8, y: 20, w: 4, h: 12, d: 4, uv: [0, 16], mirror: true }),
        modern ? cuboid({ ...base, x: 8, y: 20, w: 4, h: 12, d: 4, uv: [0, 48], grow: 0.5, cls: 'layer' }) : null,
      ]),
      ]),
    ]);
    // Zufälliger Versatz, damit nicht alle Modelle im Gleichschritt laufen
    root.style.setProperty('--delay', `${-(Math.random() * 1.4).toFixed(2)}s`);
    root.append(model);
  });
  return root;
}
