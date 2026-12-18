// PenguAttack 2026 Dashboard – lädt data/stats.json und rendert Übersicht, Ranglisten und Spielerprofile.
const $ = (sel) => document.querySelector(sel);
const nf = new Intl.NumberFormat('de-DE');
const nf1 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const TEX = 'https://cdn.jsdelivr.net/gh/InventivetalentDev/minecraft-assets@1.21.4/assets/minecraft/textures/';
const GROUP_COLORS = {
  'Allgemein': 'var(--grass)',
  'Bewegung': 'var(--diamond)',
  'Bergbau & Bauen': 'var(--gold)',
  'Kampf': 'var(--redstone)',
  'Leben & Welt': 'var(--emerald)',
};
const achievementsOf = (p) => ACHIEVEMENTS.filter((a) => !a.modpack || data.modpack)
  .map((a) => ({ ...a, current: achievementValue(a, p), done: achievementValue(a, p) >= a.goal }));

// Minecraft-Köpfe für Mobs (MHF = offizielle Mob-Köpfe von Mojang)
const MOB_HEADS = {
  zombie: 'Zombie', skeleton: 'Skeleton', creeper: 'Creeper', spider: 'Spider', cave_spider: 'CaveSpider',
  enderman: 'Enderman', blaze: 'Blaze', ghast: 'Ghast', slime: 'Slime', magma_cube: 'LavaSlime',
  zombified_piglin: 'PigZombie', cow: 'Cow', pig: 'Pig', sheep: 'Sheep', chicken: 'Chicken',
  villager: 'Villager', iron_golem: 'Golem', squid: 'Squid', mooshroom: 'MushroomCow', wither_skeleton: 'WSkeleton',
};

let data = null;
let metrics = {};
let ranks = {};
let rankGroup = 'Alle';
const expanded = new Set();

// ---------- Formatierung ----------
const fmt = {
  num: (n) => nf.format(Math.round(n)),
  compact: (n) => (n >= 1e6 ? nf1.format(n / 1e6) + ' Mio.' : nf.format(Math.round(n))),
  // Minecraft zählt 20 Ticks pro Sekunde
  time: (ticks) => {
    const h = Math.floor(ticks / 72000);
    const m = Math.floor((ticks % 72000) / 1200);
    return h ? `${nf.format(h)} h ${m} min` : `${m} min`;
  },
  hours: (ticks) => (ticks < 72000 ? Math.floor(ticks / 1200) + ' min' : nf1.format(ticks / 72000) + ' h'),
  dist: (cm) => (cm >= 100000 ? nf1.format(cm / 100000) + ' km' : nf.format(Math.round(cm / 100)) + ' m'),
  // Schaden wird in Zehntel-Lebenspunkten gezählt, 2 Lebenspunkte = 1 Herz
  hearts: (v) => nf.format(Math.round(v / 20)) + ' ♥',
  ratio: (v) => nf2.format(v),
  ago: (ms) => {
    const min = Math.round((Date.now() - ms) / 60000);
    if (min < 2) return 'gerade eben';
    if (min < 60) return `vor ${min} min`;
    if (min < 1440) return `vor ${Math.round(min / 60)} h`;
    const days = Math.round(min / 1440);
    return days === 1 ? 'vor 1 Tag' : `vor ${days} Tagen`;
  },
  dateTime: (ms) => new Date(ms).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + ' Uhr',
  // Deutsche Namen kommen aus den Daten, Mod-IDs ("create:cogwheel") werden lesbar gemacht
  name: (id, kind = 'items') => data.names?.[kind]?.[id] || id.split(':').pop().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
};
const value = (key, v) => fmt[metrics[key].format](v);
const color = (key) => GROUP_COLORS[metrics[key].group];

// ---------- DOM-Helfer ----------
function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'style') node.style.cssText = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) node.setAttribute(k, v);
  }
  for (const c of [children].flat(Infinity)) if (c != null && c !== false) node.append(c instanceof Node ? c : document.createTextNode(c));
  return node;
}
const fill = (target, children) => target.replaceChildren(...[children].flat(Infinity).filter(Boolean));
const playerLink = (name) => '#spieler/' + encodeURIComponent(name);

function head(name, cls = 'head', size = 64) {
  const img = el('img', { class: cls, alt: '', src: `https://mc-heads.net/avatar/${encodeURIComponent(name)}/${size}` });
  img.onerror = () => { img.onerror = null; img.src = `https://mc-heads.net/avatar/MHF_Steve/${size}`; };
  return img;
}

function slot(child, size = '') {
  return el('span', { class: `slot ${size}` }, child);
}

function tex(path) {
  const img = el('img', { src: TEX + path + '.png', alt: '' });
  img.onerror = () => { img.style.visibility = 'hidden'; };
  return img;
}

// Blocktexturen: Es gibt nicht für jeden Block eine Datei mit seinem Namen
// (z.B. grass_block_side, oak_planks für oak_stairs). Daher mehrere Kandidaten probieren.
const texHit = new Map();
function blockCandidates(id) {
  const base = id.replace(/_(stairs|slab|wall|fence|fence_gate|pressure_plate|button)$/, '');
  return [`block/${id}`, `block/${id}_side`, `block/${id}_front`, `item/${id}`, `block/${id}_top`,
    `block/${base}`, `block/${base}_planks`, `block/${base}s`];
}
// Für Mod-Blöcke gibt es keine Texturen im CDN: Pixel-Symbol mit Farbe aus dem Namen erzeugen
const genCache = {};
function genIcon(id) {
  if (!genCache[id]) {
    let hash = 0;
    for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const ctx = c.getContext('2d');
    ctx.fillStyle = `hsl(${Math.abs(hash) % 360} 45% 48%)`;
    ctx.fillRect(0, 0, 8, 8);
    for (let i = 0; i < 64; i++) {
      hash = (hash * 1103515245 + 12345) | 0;
      const shade = ((hash >>> 16) % 5) - 2;
      if (!shade) continue;
      ctx.fillStyle = shade > 0 ? `rgba(255,255,255,${shade * 0.1})` : `rgba(0,0,0,${-shade * 0.14})`;
      ctx.fillRect(i % 8, Math.floor(i / 8), 1, 1);
    }
    genCache[id] = c.toDataURL();
  }
  return el('img', { src: genCache[id], alt: '' });
}

function blockIcon(id) {
  if (id.includes(':')) {
    if (!id.startsWith('minecraft:')) return slot(genIcon(id), 'sm');
    id = id.slice(10);
  }
  const list = blockCandidates(id);
  let i = texHit.get(id) ?? 0;
  const img = el('img', { src: TEX + list[i] + '.png', alt: '' });
  img.onload = () => texHit.set(id, i);
  img.onerror = () => {
    i += 1;
    if (i < list.length) img.src = TEX + list[i] + '.png';
    else { img.onerror = null; img.src = TEX + 'block/barrier.png'; texHit.set(id, list.length); }
  };
  return slot(img, 'sm');
}
function mobIcon(id) {
  if (!MOB_HEADS[id]) return slot(tex('item/bone'), 'sm');
  return slot(el('img', { src: `https://mc-heads.net/avatar/MHF_${MOB_HEADS[id]}/32`, alt: '' }), 'sm');
}

// ---------- Berechnungen ----------
function computeRanks() {
  ranks = {};
  for (const key of Object.keys(metrics)) {
    const sorted = [...data.players].sort((a, b) => b.stats[key] - a.stats[key]);
    ranks[key] = {};
    sorted.forEach((p, i) => {
      // Gleichstand = gleicher Platz
      const prev = sorted[i - 1];
      ranks[key][p.uuid] = prev && prev.stats[key] === p.stats[key] ? ranks[key][prev.uuid] : i + 1;
    });
  }
}
const leaderOf = (key) => [...data.players].sort((a, b) => b.stats[key] - a.stats[key])[0];
const findPlayer = (name) => data.players.find((p) => p.name.toLowerCase() === String(name).toLowerCase());
const playerColor = (i) => `hsl(${(i * 360) / data.players.length + 90} 62% 58%)`;

function countUp(node, target, format) {
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / 900);
    node.textContent = format(target * (1 - Math.pow(1 - t, 3)));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ---------- Bausteine ----------
function kpiBig(key, total, sub, animate = true) {
  // In den großen Kacheln reicht die Spielzeit in Stunden, sonst bricht die Zeile um
  const format = metrics[key].format === 'time' ? fmt.hours : fmt[metrics[key].format];
  const valueNode = el('div', { class: 'value' }, format(total));
  if (animate) countUp(valueNode, total, format);
  return el('div', { class: 'card kpi-big', style: `--accent:${color(key)}` }, [
    el('div', { class: 'top' }, [el('span', { class: 'label' }, metrics[key].label), slot(tex(metrics[key].icon))]),
    valueNode,
    sub ? el('div', { class: 'sub' }, sub) : null,
  ]);
}

function groupCards(stats, player) {
  const groups = {};
  for (const m of data.metrics) (groups[m.group] ||= []).push(m);
  return Object.entries(groups).map(([group, list]) => el('div', { class: 'card group', style: `--accent:${GROUP_COLORS[group]}` }, [
    el('h3', {}, group),
    ...list.map((m) => {
      const rank = player && ranks[m.key][player.uuid];
      return el('div', { class: 'metric-row' }, [
        slot(tex(m.icon), 'sm'),
        el('span', { class: 'name' }, m.label + (!player && m.agg === 'max' ? ' (Rekord)' : '')),
        el('span', { class: 'val' }, value(m.key, stats[m.key])),
        player ? el('span', { class: `rank-tag ${rank === 1 && stats[m.key] > 0 ? 'first' : ''}` }, stats[m.key] > 0 ? `#${rank}` : '–') : null,
      ]);
    }),
  ]));
}

function distanceBars(distance) {
  const rows = Object.entries(distance).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return el('p', { class: 'empty' }, 'Noch keine Daten');
  return rows.map(([k, v]) => el('div', { class: 'bar-row' }, [
    el('span', {}, data.distanceLabels[k] || k),
    el('span', { class: 'num' }, fmt.dist(v)),
    el('div', { class: 'track' }, el('div', { class: 'fill', style: `width:${(v / rows[0][1]) * 100}%` })),
  ]));
}

function itemList(items, icon = blockIcon, n = 8) {
  if (!items.length) return el('p', { class: 'empty' }, 'Noch keine Daten');
  const kind = icon === mobIcon ? 'entities' : 'items';
  return items.slice(0, n).map((b) => el('div', { class: 'list-row' }, [
    icon(b.id), el('span', { class: 'name' }, fmt.name(b.id, kind)), el('span', { class: 'num' }, fmt.compact(b.count)),
  ]));
}

// ---------- Tooltips (wie die Item-Tooltips in Minecraft) ----------
const tips = new WeakMap();
// Hängt an ein Element einen Tooltip; build() liefert den Inhalt erst beim Hovern
function tip(node, build) {
  tips.set(node, build);
  node.classList.add('has-tip');
  return node;
}
const tipBox = el('div', { class: 'mc-tip', role: 'tooltip', hidden: true });
document.body.append(tipBox);
let tipTarget = null;
function placeTip(x, y) {
  const r = tipBox.getBoundingClientRect();
  const left = x + 16 + r.width > innerWidth - 8 ? Math.max(8, x - 16 - r.width) : x + 16;
  const top = y + 16 + r.height > innerHeight - 8 ? Math.max(8, y - 12 - r.height) : y + 16;
  tipBox.style.transform = `translate(${left}px, ${top}px)`;
}
function showTip(target, x, y) {
  if (tipTarget !== target) {
    tipTarget = target;
    fill(tipBox, tips.get(target)());
  }
  tipBox.hidden = false;
  placeTip(x, y);
}
const hideTip = () => { tipTarget = null; tipBox.hidden = true; };
const tipOwner = (node) => { for (let n = node; n && n !== document; n = n.parentNode) if (tips.has(n)) return n; return null; };
document.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  const t = tipOwner(e.target);
  if (t) showTip(t, e.clientX, e.clientY); else if (tipTarget) hideTip();
});
// Auf dem Handy: antippen zeigt den Tooltip, nochmal tippen (oder woanders) blendet ihn aus
document.addEventListener('click', (e) => {
  if (e.pointerType === 'mouse') return;
  const t = tipOwner(e.target);
  if (!t || t === tipTarget) return hideTip();
  if (t.closest('a') && !t.matches('.what, .pbadge, .award')) return;
  e.preventDefault();
  showTip(t, e.clientX, e.clientY);
});
addEventListener('scroll', () => tipTarget && hideTip(), { passive: true });

// Bausteine für den Inhalt
const T = {
  title: (text, col) => el('div', { class: 'tip-title', style: col ? `color:${col}` : '' }, text),
  sub: (text) => text && el('div', { class: 'tip-sub' }, text),
  line: (text, cls = '') => text && el('div', { class: `tip-line ${cls}` }, text),
  list: (label, items) => items && items.length ? [el('div', { class: 'tip-label' }, label), el('ul', {}, items.map((i) => el('li', {}, i)))] : null,
  when: (ev) => el('div', { class: 'tip-when' }, ev.since && ev.since < ev.t - 60000
    ? `zwischen ${fmt.dateTime(ev.since)} und ${fmt.dateTime(ev.t)}` : fmt.dateTime(ev.t)),
};

const KIND_COLORS = {
  advancement: 'var(--grass)', quest: 'var(--amethyst)', chapter: 'var(--gold)', death: 'var(--redstone)',
  boss: 'var(--amethyst)', milestone: 'var(--diamond)', find: 'var(--diamond)', playtime: 'var(--grass)', achievement: 'var(--gold)', title: 'var(--gold)', join: 'var(--emerald)',
};
// Was ein Ereignis bedeutet – für Tooltips im Feed, im Profil und im Quests-Reiter
function eventTip(ev) {
  const c = KIND_COLORS[ev.kind];
  switch (ev.kind) {
    case 'advancement': return [T.title(ev.title, c), T.line(ev.desc || 'Ohne Beschreibung'), T.line(ev.detail, 'muted'), T.line('Minecraft-Fortschritt', 'muted'), T.when(ev)];
    case 'quest': return [T.title(ev.title, c), T.sub(ev.subtitle), (ev.desc || []).map((d) => T.line(d)),
      T.list('Aufgaben', ev.tasks), T.list('Belohnungen', ev.rewards), T.line(ev.detail && `Kapitel: ${ev.detail}`, 'muted'), T.when(ev)];
    case 'chapter': return [T.title(ev.title, c), (ev.desc || []).map((d) => T.line(d)), T.when(ev)];
    case 'death': return [T.title(ev.count > 1 ? `${ev.count}× gestorben` : 'Gestorben', c),
      ev.causes && ev.causes.length ? T.list('Getötet von', ev.causes.map((x) => `${x.count > 1 ? x.count + '× ' : ''}${x.name}`))
        : T.line('Todesursache unbekannt – z. B. Sturz, Lava, Ertrinken oder Hunger', 'muted'),
      T.line('Minecraft speichert keine Uhrzeit für Tode, darum ist sie nur ungefähr.', 'muted'), T.when(ev)];
    case 'boss': return [T.title(ev.title, c), T.line(`Boss besiegt${ev.count > 1 ? ` (${ev.count}×)` : ''}. Einer der schwersten Kämpfe im Spiel.`), T.when(ev)];
    case 'find': return [T.title(ev.title, c), T.line('Selbst abgebaut seit dem letzten Abruf.'), T.when(ev)];
    case 'playtime': return [T.title(`${ev.title} Spielzeit`, c), T.line('Meilenstein der gesamten Spielzeit auf dem Server.'), T.when(ev)];
    case 'achievement': return [T.title(ev.title, TIERS[ev.tier] || c), T.sub(ev.tier && TIER_INFO[ev.tier]), T.line(ev.desc), T.line('Eigener Erfolg von PenguAttack 2026', 'muted'), T.when(ev)];
    case 'title': return [T.title(`Titel „${ev.title}“`, c), T.line(ev.desc), T.line(ev.detail, 'muted'), T.when(ev)];
    case 'milestone': {
      const x = milestoneList().find((m) => m.id === milestoneId(ev.key, ev.goal));
      return [...(x ? milestoneTip(x) : [T.title(ev.title, c)]), T.when(ev)];
    }
    case 'join': return [T.title('Neu auf dem Server', c), T.line('Hat zum ersten Mal auf dem Server gespielt. Willkommen!'), T.when(ev)];
    default: return [T.title(ev.title || 'Ereignis'), T.when(ev)];
  }
}

// Eigene Titel, vergeben in config.json über die Spieler-ID (UUID, mit oder ohne Bindestriche)
// Eigene Titel aus config.json – Schlüssel ist der Spielername oder die Spieler-ID (Groß-/Kleinschreibung egal)
function customTitlesOf(p) {
  const all = data.customTitles || {};
  const norm = (u) => String(u || '').toLowerCase().replace(/-/g, '');
  const mine = new Set([norm(p.uuid), norm(p.name)]);
  return Object.keys(all).filter((k) => mine.has(norm(k))).flatMap((k) => [].concat(all[k])).filter((t) => t && t.title);
}
function customTitleTip(t) {
  return [T.title(`Titel „${t.title}“`, t.color || 'var(--gold)'), t.desc ? T.line(t.desc) : null, T.line('Persönlicher Titel – vom Server vergeben.', 'muted')];
}

// Titel aus der Hall of Fame: was er bedeutet und wer ihn gerade hat
const AWARD_INFO = Object.fromEntries(AWARDS.map(([key, title, desc]) => [key, { title, desc }]));
function awardTip(key) {
  const p = leaderOf(key);
  const second = [...data.players].sort((a, b) => b.stats[key] - a.stats[key])[1];
  return [T.title(`Titel „${AWARD_INFO[key].title}“`, color(key)), T.line(AWARD_INFO[key].desc),
    T.line(`Kategorie: ${metrics[key].label}`, 'muted'),
    p ? T.line(`Inhaber: ${p.name} mit ${value(key, p.stats[key])}`) : null,
    second && second.stats[key] ? T.line(`Dahinter: ${second.name} mit ${value(key, second.stats[key])}`, 'muted') : null,
    T.line('Der Titel wandert, sobald jemand anderes vorne liegt.', 'muted')];
}
function metricTip(m, p) {
  const sorted = [...data.players].sort((a, b) => b.stats[m.key] - a.stats[m.key]);
  const second = sorted.find((x) => x.uuid !== p.uuid);
  return [T.title(`Platz 1: ${m.label}`, GROUP_COLORS[m.group]), T.line(`${p.name} liegt mit ${value(m.key, p.stats[m.key])} in dieser Kategorie vorne.`),
    second ? T.line(`Zweiter: ${second.name} mit ${value(m.key, second.stats[m.key])}`, 'muted') : null, T.line(`Bereich: ${m.group}`, 'muted')];
}
function achievementTip(a) {
  const f = a.format ? fmt[a.format] : fmt.num;
  return [T.title(a.title, TIERS[a.tier]), T.sub(TIER_INFO[a.tier]), T.line(a.desc),
    a.done ? T.line('✔ Freigeschaltet', 'good') : T.line(`Fortschritt: ${f(Math.min(a.current, a.goal))} von ${f(a.goal)} (${percent(Math.min(a.current, a.goal), a.goal)} %)`),
    a.modpack ? T.line('Zählt Quests aus dem Modpack', 'muted') : null];
}

// ---------- Server-Meilensteine ----------
const mvpName = (mvp) => (mvp && (playerByUuid(mvp.uuid)?.name || mvp.name)) || null;
function milestoneList() {
  return MILESTONES.filter((m) => metrics[m.key] && (!m.modpack || data.modpack)).flatMap((m) => m.goals.map(([goal, name, title], tier) => {
    const id = milestoneId(m.key, goal);
    return { m, goal, name, title, tier, id, state: data.milestones?.[id] || null };
  }));
}
// Ziele lesbar: "100 h", "1.000 km", "10.000"
function goalText(key, goal) {
  if (key === 'playTicks') return `${fmt.num(goal / 72000)} h`;
  if (key === 'distanceCm') return `${fmt.num(goal / 1e5)} km`;
  return fmt.num(goal);
}
function milestoneTip(x) {
  const total = data.totals.stats[x.m.key] || 0;
  const s = x.state;
  return [T.title(`Meilenstein „${x.name}“`, 'var(--diamond)'),
    T.line(`Ziel: ${goalText(x.m.key, x.goal)} ${x.m.label} – alle Spieler zusammen`),
    s ? T.line(`✔ Erreicht am ${fmt.dateTime(s.t)}`, 'good')
      : T.line(`Stand: ${value(x.m.key, total)} (${percent(Math.min(total, x.goal), x.goal)} %)`),
    T.line(`Titel: „${x.title}“`),
    s?.mvp ? T.line(`Geht an ${mvpName(s.mvp)} – ${Math.round(s.mvp.share * 100)} % beigetragen`)
      : s ? null : T.line('Wer beim Erreichen am meisten beigetragen hat, bekommt den Titel – und behält ihn für immer.', 'muted')];
}

function renderMilestones() {
  const list = milestoneList();
  const byKey = MILESTONES.filter((m) => list.some((x) => x.m === m));
  fill($('#milestones'), byKey.map((m) => {
    const goals = list.filter((x) => x.m === m);
    const total = data.totals.stats[m.key] || 0;
    const next = goals.find((x) => !x.state);
    const done = goals.filter((x) => x.state).length;
    return el('div', { class: 'card milestone', style: `--accent:${color(m.key)}` }, [
      el('div', { class: 'ms-head' }, [
        slot(tex(metrics[m.key].icon)),
        el('div', { class: 'ms-head-text' }, [el('h3', {}, m.label), el('div', { class: 'muted small' }, `${value(m.key, total)} gesamt · ${done}/${goals.length} erreicht`)]),
      ]),
      next ? el('div', { class: 'bar-row' }, [
        el('span', { class: 'num' }, `Nächstes Ziel: ${goalText(m.key, next.goal)}`),
        el('span', { class: 'num' }, `${percent(Math.min(total, next.goal), next.goal)} %`),
        el('div', { class: 'track' }, el('div', { class: 'fill', style: `width:${percent(Math.min(total, next.goal), next.goal)}%` })),
      ]) : el('div', { class: 'got' }, '✔ Alle Meilensteine erreicht'),
      el('div', { class: 'ms-goals' }, goals.map((x) => {
        const who = mvpName(x.state?.mvp);
        return tip(el('div', { class: `ms-goal ${x.state ? 'done' : 'open'}` }, [
          el('span', { class: 'ms-check' }, x.state ? '✔' : '○'),
          el('span', { class: 'ms-name' }, [x.name, el('span', { class: 'muted' }, ` · ${goalText(m.key, x.goal)}`)]),
          who ? el('a', { class: 'ms-mvp', href: playerLink(who) }, [head(who, 'head', 32), `„${x.title}“`])
            : el('span', { class: 'ms-title' }, `„${x.title}“`),
        ]), () => milestoneTip(x));
      })),
    ]);
  }));
}

// ---------- Live-Feed ----------
// [Text davor, Text danach, Mehrzahl für zusammengefasste Einträge]
const FEED_TEXT = {
  advancement: ['hat den Fortschritt', 'erzielt', 'Fortschritte'],
  quest: ['hat die Quest', 'abgeschlossen', 'Quests'],
  chapter: ['hat das Kapitel', 'komplett abgeschlossen', 'Kapitel'],
  death: ['ist gestorben – getötet von', '', 'Tode'],
  boss: ['hat', 'besiegt', 'Bosse'],
  find: ['hat', 'gefunden', 'Funde'],
  playtime: ['hat', 'Spielzeit erreicht', 'Meilensteine'],
  achievement: ['hat den Erfolg', 'freigeschaltet', 'Erfolge'],
  title: ['hat den Titel', 'erobert', 'Titel'],
  join: ['ist', 'auf dem Server', 'Logins'],
  milestone: ['erhält den Titel', 'erreicht', 'Meilensteine'],
};
const playerByUuid = (uuid) => data.players.find((p) => p.uuid === uuid);

// Mehrere Ereignisse derselben Person kurz hintereinander zu einem Eintrag zusammenfassen
function groupFeed(events) {
  const groups = [];
  for (const ev of events) {
    const who = ev.uuid || ev.team?.name;
    const last = groups[groups.length - 1];
    if (last && last.who === who && last.kind === ev.kind && last.t - ev.t < 5 * 60000) last.items.push(ev);
    else groups.push({ who, kind: ev.kind, t: ev.t, items: [ev], uuid: ev.uuid, team: ev.team });
  }
  return groups;
}

const whatTag = (ev, text = ev.title) => tip(el('b', { class: 'what' }, text), () => eventTip(ev));

function feedSentence(g) {
  const first = g.items[0];
  const [before, after, plural] = FEED_TEXT[g.kind] || ['hat', '', 'Ereignisse'];
  if (g.kind === 'death') {
    const n = g.items.reduce((a, e) => a + (e.count || 1), 0);
    if (g.items.length === 1 && first.title) return [' ist gestorben – getötet von ', whatTag(first)];
    return [' ', whatTag(first, n > 1 ? `ist ${n}× gestorben` : 'ist gestorben')];
  }
  if (g.kind === 'join') return [' ist ', whatTag(first, 'neu auf dem Server'), ' – willkommen!'];
  if (g.kind === 'milestone' && g.items.length === 1) {
    return [' erhält den Titel ', whatTag(first, `„${first.award}“`), el('span', { class: 'muted' }, ` · Server-Meilenstein „${first.title}“ erreicht`)];
  }
  if (g.items.length === 1) {
    return [` ${before} `, whatTag(first), after ? ` ${after}` : '',
      first.detail && (g.kind === 'quest' || g.kind === 'title') ? el('span', { class: 'muted' }, ` · ${first.detail}`) : null];
  }
  const shown = g.items.slice(0, 3).flatMap((ev, i) => [i ? ', ' : '', whatTag(ev)]);
  return [` hat ${g.items.length} ${plural} ${after.replace('komplett ', '')}: `, shown, g.items.length > 3 ? ` +${g.items.length - 3}` : ''];
}

function feedIcon(g) {
  const first = g.items[0];
  if ((g.kind === 'death' || g.kind === 'boss') && first.cause) return mobIcon(first.cause);
  if (first.icon && !first.icon.includes(':')) return slot(tex(first.icon), 'sm');
  return blockIcon(first.icon || 'minecraft:book');
}

function feedList(events, limit) {
  const groups = groupFeed(events).slice(0, limit);
  if (!groups.length) return el('p', { class: 'empty' }, 'Noch nichts passiert – sobald jemand etwas erreicht, steht es hier.');
  return groups.map((g) => {
    const p = g.uuid && playerByUuid(g.uuid);
    return el('div', { class: `feed-row feed-${g.kind}` }, [
      p ? el('a', { href: playerLink(p.name) }, head(p.name))
        : el('span', { class: 'team-dot', style: `background:${g.team?.color || 'var(--grass)'}` }),
      el('div', { class: 'feed-text' }, [
        p ? el('a', { class: 'who', href: playerLink(p.name) }, p.name) : el('b', {}, g.team?.name || 'Jemand'),
        feedSentence(g),
      ]),
      tip(feedIcon(g), () => eventTip(g.items[0])),
      el('span', { class: 'feed-time', title: new Date(g.t).toLocaleString('de-DE') }, fmt.ago(g.t)),
    ]);
  });
}

let feedLimit = 10;
function renderFeed() {
  const total = groupFeed(data.feed).length;
  fill($('#feed'), [
    feedList(data.feed, feedLimit),
    total > feedLimit ? el('button', { class: 'more', onclick: () => { feedLimit += 20; renderFeed(); } }, `▼ Mehr anzeigen (${total - feedLimit} weitere)`) : null,
  ]);
}

// ---------- Übersicht ----------
function renderOverview(animate) {
  const t = data.totals;
  fill($('#hero-sub'), !t.players ? 'Noch keine Statistiken – sobald jemand auf dem Server gespielt hat, erscheinen sie hier.' : [
    el('b', {}, `${t.players} Spieler`), ' haben zusammen ',
    el('b', {}, value('playTicks', t.stats.playTicks)), ' gespielt und dabei ',
    el('b', {}, value('distanceCm', t.stats.distanceCm)), ' zurückgelegt.',
  ]);

  fill($('#hero-kpis'), [
    kpiBig('playTicks', t.stats.playTicks, `Ø ${fmt.time(t.stats.playTicks / Math.max(t.players, 1))} pro Spieler`, animate),
    kpiBig('distanceCm', t.stats.distanceCm, `≈ ${nf.format(Math.round(t.stats.distanceCm / 100))} Blöcke weit`, animate),
    kpiBig('minedTotal', t.stats.minedTotal, `${t.uniqueBlocksMined} verschiedene Blockarten`, animate),
    kpiBig('placedTotal', t.stats.placedTotal, `${fmt.num(t.stats.crafted)} Items gecraftet`, animate),
  ]);

  renderFeed();

  fill($('#awards'), AWARDS.filter(([key]) => metrics[key]).map(([key, title]) => {
    const p = leaderOf(key);
    if (!p || !p.stats[key]) return null;
    return tip(el('a', { class: 'card award', href: playerLink(p.name), style: `--accent:${color(key)}` }, [
      el('span', { class: 'avatar' }, [head(p.name), slot(tex(metrics[key].icon), 'sm')]),
      el('div', { class: 'text' }, [
        el('div', { class: 'title' }, title),
        el('div', { class: 'who' }, p.name),
        el('div', { class: 'what' }, `${value(key, p.stats[key])} ${metrics[key].label}`),
      ]),
    ]), () => awardTip(key));
  }).filter(Boolean));

  renderMilestones();

  fill($('#totals'), groupCards(t.stats));

  const totalTicks = Math.max(t.stats.playTicks, 1);
  fill($('#playtime-share'), [
    el('div', { class: 'share' }, data.players.map((p, i) => el('span', {
      title: `${p.name}: ${fmt.time(p.stats.playTicks)}`,
      style: `width:${(p.stats.playTicks / totalTicks) * 100}%;background:${playerColor(i)}`,
    }))),
    el('div', { class: 'legend' }, data.players.map((p, i) => el('div', {}, [
      el('i', { style: `background:${playerColor(i)}` }), el('span', {}, p.name),
      el('b', {}, Math.round((p.stats.playTicks / totalTicks) * 100) + ' %'),
    ]))),
  ]);
  fill($('#distance'), distanceBars(t.distance));
  fill($('#top-mined'), itemList(t.topMined));
  fill($('#top-placed'), itemList(t.topPlaced));
  fill($('#top-killed'), itemList(t.topKilled, mobIcon));
  fill($('#top-killed-by'), itemList(t.topKilledBy, mobIcon));
}

// ---------- Ranglisten ----------
function renderRankings() {
  const groups = ['Alle', ...Object.keys(GROUP_COLORS)];
  fill($('#group-filter'), groups.map((g) => el('button', {
    class: `chip ${g === rankGroup ? 'active' : ''}`,
    style: g !== 'Alle' ? `--accent:${GROUP_COLORS[g]}` : null,
    onclick: () => { rankGroup = g; renderRankings(); },
  }, g)));

  const list = data.metrics.filter((m) => rankGroup === 'Alle' || m.group === rankGroup);
  fill($('#rankings'), list.map((m) => {
    const sorted = [...data.players].sort((a, b) => b.stats[m.key] - a.stats[m.key]).filter((p) => p.stats[m.key] > 0);
    const max = sorted[0]?.stats[m.key] || 1;
    const open = expanded.has(m.key);
    const shown = open ? sorted : sorted.slice(0, 5);
    return el('div', { class: 'card ranking', style: `--accent:${GROUP_COLORS[m.group]}` }, [
      el('div', { class: 'head-line' }, [slot(tex(m.icon)), el('div', { style: 'flex:1' }, [el('div', { class: 'group-tag' }, m.group), el('h3', {}, m.label)])]),
      sorted.length ? shown.map((p) => {
        const pos = ranks[m.key][p.uuid];
        return el('a', { class: 'rank-row', href: playerLink(p.name) }, [
          el('span', { class: `pos pos-${pos}` }, pos),
          head(p.name),
          el('div', { class: 'meta' }, [
            el('div', { class: 'pname' }, p.name),
            el('div', { class: 'track' }, el('div', { class: 'fill', style: `width:${(p.stats[m.key] / max) * 100}%` })),
          ]),
          el('span', { class: 'v', style: `color:${GROUP_COLORS[m.group]}` }, value(m.key, p.stats[m.key])),
        ]);
      }) : el('p', { class: 'empty' }, 'Noch hat das niemand geschafft'),
      sorted.length > 5 ? el('button', {
        class: 'more',
        onclick: () => { open ? expanded.delete(m.key) : expanded.add(m.key); renderRankings(); },
      }, open ? '▲ Weniger anzeigen' : `▼ Alle ${sorted.length} anzeigen`) : null,
    ]);
  }));
}

// ---------- Modpack ----------
function statCard(label, valueText, sub, accent, iconNode) {
  return el('div', { class: 'card kpi-big', style: `--accent:${accent}` }, [
    el('div', { class: 'top' }, [el('span', { class: 'label' }, label), iconNode]),
    el('div', { class: 'value' }, valueText),
    sub ? el('div', { class: 'sub' }, sub) : null,
  ]);
}

const percent = (a, b) => (b ? Math.round((a / b) * 100) : 0);

// ---------- Kapitel-Fortschritt: Kacheln, gruppiert wie im Questbuch ----------
const chapterState = { filter: 'all' };
function chapterIcon(id) {
  // Mit den ausgelesenen Mod-Daten gibt es echte Symbole, sonst Vanilla-Textur bzw. Platzhalter
  if (id && window.MP?.items?.[id]) return el('span', { class: 'slot sm' }, MP.icon(id));
  return blockIcon(id || 'minecraft:book');
}
function chapterProgress(mp) {
  const list = mp.chapters;
  const done = (c) => c.best && c.best.done >= c.total;
  const started = list.filter((c) => c.best?.done > 0);
  const complete = list.filter(done);
  const box = el('div');
  const draw = () => {
    const shown = list.filter((c) => chapterState.filter === 'all' || (chapterState.filter === 'started' ? c.best?.done > 0 && !done(c) : done(c)));
    const groups = new Map();
    for (const c of shown) { if (!groups.has(c.group)) groups.set(c.group, []); groups.get(c.group).push(c); }
    const hasWiki = !!document.getElementById('view-wiki');
    const tile = (c) => {
      const pct = percent(c.best?.done || 0, c.total);
      return el(hasWiki ? 'a' : 'div', { class: `chapter-tile ${done(c) ? 'complete' : ''} ${c.best?.done ? '' : 'untouched'}`, href: hasWiki && c.id ? `#wiki/kapitel/${c.id}` : null, title: c.title }, [
        chapterIcon(c.icon),
        el('div', { class: 'ct-body' }, [
          el('div', { class: 'ct-title' }, c.title),
          el('div', { class: 'track' }, el('div', { class: 'fill', style: `width:${pct}%;--accent:${c.best?.color || 'var(--amethyst)'}` })),
          el('div', { class: 'ct-meta' }, [
            el('span', {}, `${c.best?.done || 0} / ${c.total} Quests`),
            el('span', { class: 'ct-teams' }, (c.teams || []).slice(0, 5).map((t) => el('i', { style: `background:${t.color}`, title: `${t.team}: ${t.done} / ${c.total}` }))),
            el('b', {}, done(c) ? '✔' : `${pct} %`),
          ]),
        ]),
      ]);
    };
    fill(box, shown.length
      ? [...groups].map(([g, cs]) => el('div', { class: 'ct-group' }, [g ? el('h4', {}, g) : null, el('div', { class: 'chapter-tiles' }, cs.map(tile))]))
      : el('p', { class: 'empty' }, chapterState.filter === 'complete' ? 'Noch kein Kapitel komplett abgeschlossen.' : 'Noch kein Kapitel angefangen.'));
  };
  const chips = el('div', { class: 'chips' }, [['all', `Alle (${list.length})`], ['started', `Angefangen (${started.length - complete.length})`], ['complete', `Abgeschlossen (${complete.length})`]].map(([v, l]) =>
    el('button', { class: `chip ${chapterState.filter === v ? 'active' : ''}`, onclick: (e) => { chapterState.filter = v; chips.querySelectorAll('.chip').forEach((x) => x.classList.toggle('active', x === e.currentTarget)); draw(); } }, l)));
  draw();
  // Echte Item-Symbole nachladen, sobald die Modpack-Daten da sind
  if (window.MP && !MP.items) MP.load().then(() => { if (box.isConnected) draw(); }).catch(() => {});
  return el('section', { class: 'card chapters-wide' }, [
    el('div', { class: 'ct-head' }, [
      el('div', {}, [el('h3', {}, 'Kapitel-Fortschritt'), el('p', { class: 'muted small' }, `${started.length} von ${list.length} Kapiteln angefangen · ${complete.length} komplett · Balken und Prozent zeigen das beste Team, Punkte alle Teams im Kapitel`)]),
      chips,
    ]),
    box,
  ]);
}

function renderModpack() {
  const mp = data.modpack;
  if (!mp) {
    fill($('#modpack'), el('p', { class: 'empty' }, 'Auf diesem Server wurden keine Modpack-Daten (FTB Quests/Teams) gefunden.'));
    return;
  }
  const members = (t) => t.members.map(playerByUuid).filter(Boolean);
  const mods = data.totals.byMod.filter((m) => m.mod !== 'minecraft');

  fill($('#modpack'), [
    el('div', { class: 'section-head page-head' }, [el('h2', {}, 'Quest-Fortschritt'), el('p', {}, `${mp.name} · Quests, Teams und Chunks aus FTB Quests, FTB Teams und FTB Chunks`)]),
    el('div', { class: 'hero-kpis' }, [
      statCard('Quests abgeschlossen', fmt.num(mp.questsDone), `von ${fmt.num(mp.totalQuests)} Quests im Modpack (alle Teams zusammen)`, 'var(--amethyst)', slot(tex('item/written_book'))),
      statCard('Kapitel', fmt.num(mp.totalChapters), `${mp.chapters.filter((c) => c.started).length} davon angefangen`, 'var(--gold)', slot(tex('item/book'))),
      statCard('Teams', fmt.num(mp.teams.length), `${mp.teams.filter((t) => t.type === 'party').length} gemeinsame Teams`, 'var(--diamond)', slot(tex('item/name_tag'))),
      statCard('Chunks beansprucht', fmt.num(mp.claimed), `${fmt.num(mp.forceLoaded)} dauerhaft geladen`, 'var(--emerald)', slot(tex('item/filled_map'))),
    ]),

    el('section', {}, [
      el('div', { class: 'section-head' }, [el('h2', {}, 'Teams'), el('p', {}, 'Quest-Fortschritt und Gebiete pro Team')]),
      el('div', { class: 'teams' }, mp.teams.map((t, i) => el('div', { class: 'card team', style: `--accent:${t.color}` }, [
        el('div', { class: 'team-head' }, [
          el('span', { class: `pos pos-${i + 1}` }, `#${i + 1}`),
          el('div', { style: 'flex:1;min-width:0' }, [el('h3', {}, t.name), el('div', { class: 'muted small' }, t.type === 'party' ? `Team mit ${t.members.length} Spielern` : 'Einzelspieler')]),
          el('div', { class: 'team-heads' }, members(t).map((p) => el('a', { href: playerLink(p.name), title: p.name }, head(p.name)))),
        ]),
        el('div', { class: 'bar-row' }, [
          el('span', {}, `${fmt.num(t.questsDone)} von ${fmt.num(mp.totalQuests)} Quests`),
          el('span', { class: 'num' }, percent(t.questsDone, mp.totalQuests) + ' %'),
          el('div', { class: 'track' }, el('div', { class: 'fill', style: `width:${percent(t.questsDone, mp.totalQuests)}%;--accent:${t.color}` })),
        ]),
        el('div', { class: 'team-stats' }, [
          el('span', {}, [el('b', {}, fmt.num(t.chaptersDone)), ' Kapitel komplett']),
          el('span', {}, [el('b', {}, fmt.num(t.claimed)), t.maxClaims ? ` / ${t.maxClaims}` : '', ' Chunks']),
          el('span', {}, [el('b', {}, fmt.num(t.forceLoaded)), ' geladen']),
          t.lastQuest ? el('span', {}, ['Letzte Quest ', el('b', {}, fmt.ago(t.lastQuest))]) : null,
        ]),
      ]))),
    ]),

    chapterProgress(mp),

    el('section', { class: 'grid-2 modpack-grid' }, [
      el('div', { class: 'card' }, [
        el('h3', {}, 'Zuletzt abgeschlossene Quests'),
        el('div', { class: 'feed' }, feedList(data.feed.filter((e) => e.kind === 'quest' || e.kind === 'chapter'), 15)),
      ]),
      el('div', { class: 'card' }, [
        el('h3', {}, 'Mods nach Blöcken'),
        el('p', { class: 'muted small' }, 'Abgebaute, platzierte und gecraftete Dinge aus Mods'),
        mods.length ? el('div', { class: 'list' }, mods.slice(0, 12).map((m) => el('div', { class: 'list-row' }, [
          slot(genIcon(m.mod), 'sm'),
          el('span', { class: 'name' }, fmt.name(m.mod)),
          el('span', { class: 'muted small' }, `${fmt.compact(m.mined)} ⛏ · ${fmt.compact(m.placed)} ▣ · ${fmt.compact(m.crafted)} ⚒`),
        ]))) : el('p', { class: 'empty' }, 'Noch keine Blöcke aus Mods abgebaut oder platziert.'),
      ]),
    ]),
  ]);
}

// ---------- Spieler ----------
function renderPlayers(name) {
  const query = $('#search').value.trim().toLowerCase();
  const selected = name ? findPlayer(name) : null;
  const visible = data.players.filter((p) => !query || p.name.toLowerCase().includes(query) || p === selected);

  fill($('#player-picker'), visible.length ? visible.map((p) => el('a', {
    class: `pick ${p === selected ? 'active' : ''}`, href: playerLink(p.name),
  }, [skinModel(p.name, 2), el('span', {}, p.name)])) : el('p', { class: 'empty' },
    data.players.length ? `Kein Spieler gefunden für „${query}“` : 'Noch keine Spieler auf dem Server gewesen.'));

  if (!selected) {
    fill($('#profile'), name ? el('p', { class: 'empty' }, `Spieler „${name}“ nicht gefunden.`) : []);
    return;
  }
  const p = selected;
  const n = data.players.length;
  // Titel aus der Hall of Fame: Spieler muss alleine oder gleichauf vorne liegen
  const titles = AWARDS.filter(([key]) => metrics[key] && p.stats[key] > 0 && ranks[key][p.uuid] === 1);
  // Titel aus Server-Meilensteinen bleiben für immer
  const msTitles = milestoneList().filter((x) => x.state?.mvp?.uuid === p.uuid);
  const ownTitles = customTitlesOf(p);
  const crowns = data.metrics.filter((m) => ranks[m.key][p.uuid] === 1 && p.stats[m.key] > 0);
  const firsts = crowns.length;
  const achievements = achievementsOf(p);
  const unlocked = achievements.filter((a) => a.done);
  const share = (key) => Math.round((p.stats[key] / Math.max(data.totals.stats[key], 1)) * 100);
  const sub = (key) => `Platz ${ranks[key][p.uuid]} von ${n} · ${share(key)} % vom Server`;

  const body = el('div', { class: 'body' }, skinModel(p.name, 7, { animate: false }));

  fill($('#profile'), [
    el('div', { class: 'card profile-head' }, [
      body,
      el('div', {}, [
        el('h2', {}, p.name),
        el('p', { class: 'muted' }, [
          `Zuletzt aktiv ${fmt.ago(p.lastSeen)} · ${p.stats.sessions} Logins · ${p.stats.advancements} Fortschritte`,
          p.team ? [' · Team ', el('b', { style: `color:${p.team.color}` }, p.team.name), ` (${p.stats.quests} Quests)`] : null,
        ]),
        el('div', { class: 'badges' }, [
          ...ownTitles.map((t) => tip(el('span', { class: 'pbadge own-title', style: `--accent:${t.color || 'var(--gold)'}` }, [t.icon ? tex(t.icon) : null, t.title]), () => customTitleTip(t))),
          ...titles.map(([key, title]) => tip(el('span', { class: 'pbadge', style: `--accent:${color(key)}` }, [tex(metrics[key].icon), title]), () => awardTip(key))),
          ...msTitles.map((x) => tip(el('span', { class: 'pbadge', style: '--accent:var(--diamond)' }, [tex(metrics[x.m.key].icon), `★ ${x.title}`]), () => milestoneTip(x))),
          firsts ? tip(el('span', { class: 'pbadge', style: '--accent:var(--gold)' }, [tex('item/gold_ingot'), `${firsts}× Platz 1`]),
            () => [T.title(`${firsts}× Platz 1`, 'var(--gold)'), T.line('Kategorien, in denen niemand mehr hat:'), el('ul', {}, crowns.map((m) => el('li', {}, `${m.label}: ${value(m.key, p.stats[m.key])}`)))]) : null,
          tip(el('span', { class: 'pbadge', style: '--accent:var(--amethyst)' }, [tex('item/experience_bottle'), `${unlocked.length}/${achievements.length} Erfolge`]),
            () => [T.title('Eigene Erfolge', 'var(--amethyst)'), T.line(`${unlocked.length} von ${achievements.length} freigeschaltet`),
              ...['diamant', 'gold', 'silber', 'bronze'].map((t) => T.line(`${t[0].toUpperCase() + t.slice(1)}: ${unlocked.filter((a) => a.tier === t).length} / ${achievements.filter((a) => a.tier === t).length}`, 'muted'))]),
        ]),
      ]),
    ]),
    el('div', { class: 'profile-kpis' }, ['playTicks', 'distanceCm', 'minedTotal', 'placedTotal'].map((k) => kpiBig(k, p.stats[k], sub(k)))),

    el('section', {}, [
      el('div', { class: 'section-head' }, [el('h2', {}, 'Titel & Abzeichen'), el('p', {}, 'Für Platz 1 in der Hall of Fame, in einzelnen Kategorien und für Server-Meilensteine')]),
      titles.length ? el('div', { class: 'awards' }, titles.map(([key, title]) => tip(el('div', { class: 'card award earned', style: `--accent:${color(key)}` }, [
        el('span', { class: 'avatar' }, [slot(tex(metrics[key].icon), 'lg'), el('span', { class: 'crown' }, '♛')]),
        el('div', { class: 'text' }, [
          el('div', { class: 'title' }, title),
          el('div', { class: 'what' }, `Platz 1 · ${value(key, p.stats[key])} ${metrics[key].label}`),
        ]),
      ]), () => awardTip(key)))) : null,
      msTitles.length ? el('div', { class: 'awards ms-titles' }, msTitles.map((x) => tip(el('div', { class: 'card award earned', style: '--accent:var(--diamond)' }, [
        el('span', { class: 'avatar' }, [slot(tex(metrics[x.m.key].icon), 'lg'), el('span', { class: 'crown star' }, '★')]),
        el('div', { class: 'text' }, [
          el('div', { class: 'title' }, x.title),
          el('div', { class: 'what' }, `Meilenstein „${x.name}“ · ${Math.round(x.state.mvp.share * 100)} % beigetragen`),
        ]),
      ]), () => milestoneTip(x)))) : null,
      !titles.length && !msTitles.length ? el('p', { class: 'empty' }, 'Noch kein Titel – überhol jemanden in einer Kategorie oder trag am meisten zu einem Server-Meilenstein bei.') : null,
      crowns.length ? el('div', { class: 'card crowns' }, [
        el('h3', {}, `Nr. 1 in ${crowns.length} ${crowns.length === 1 ? 'Kategorie' : 'Kategorien'}`),
        el('div', { class: 'chips' }, crowns.map((m) => tip(el('a', { class: 'pbadge', href: '#ranglisten', style: `--accent:${GROUP_COLORS[m.group]}` }, [
          tex(m.icon), `${m.label}: ${value(m.key, p.stats[m.key])}`,
        ]), () => metricTip(m, p)))),
      ]) : null,
    ]),

    el('section', {}, [
      el('div', { class: 'section-head' }, [el('h2', {}, 'Erfolge'), el('p', {}, `${unlocked.length} von ${achievements.length} freigeschaltet`)]),
      el('div', { class: 'achievements' }, [...unlocked, ...achievements.filter((a) => !a.done)].map((a) => {
        const fmtA = a.format ? fmt[a.format] : fmt.num;
        return tip(el('div', { class: `card achievement ${a.done ? 'done' : 'locked'}`, style: `--accent:${TIERS[a.tier]}` }, [
          slot(tex(a.icon), 'lg'),
          el('div', { class: 'text' }, [
            el('div', { class: 'title' }, [a.title, el('span', { class: 'tier' }, a.tier)]),
            el('div', { class: 'what' }, a.desc),
            a.done ? el('div', { class: 'got' }, '✔ Freigeschaltet')
              : el('div', { class: 'bar-row' }, [
                el('span', { class: 'num' }, `${fmtA(Math.min(a.current, a.goal))} / ${fmtA(a.goal)}`),
                el('span', { class: 'num' }, percent(Math.min(a.current, a.goal), a.goal) + ' %'),
                el('div', { class: 'track' }, el('div', { class: 'fill', style: `width:${percent(Math.min(a.current, a.goal), a.goal)}%` })),
              ]),
          ]),
        ]), () => achievementTip(a));
      })),
    ]),

    el('section', {}, [el('div', { class: 'groups' }, groupCards(p.stats, p))]),
    el('section', { class: 'grid-3' }, [
      el('div', { class: 'card' }, [el('h3', {}, 'Letzte Aktivitäten'), el('div', { class: 'feed' }, feedList(p.recent || [], 10))]),
      el('div', { class: 'card' }, [el('h3', {}, 'Strecke nach Art'), el('div', { class: 'bars' }, distanceBars(p.distance))]),
      el('div', { class: 'card' }, [el('h3', {}, 'Meist abgebaut'), el('div', { class: 'list' }, itemList(p.topMined))]),
      el('div', { class: 'card' }, [el('h3', {}, 'Meist platziert'), el('div', { class: 'list' }, itemList(p.topPlaced))]),
      el('div', { class: 'card' }, [el('h3', {}, 'Besiegte Mobs'), el('div', { class: 'list' }, itemList(p.topKilled, mobIcon))]),
      el('div', { class: 'card' }, [el('h3', {}, 'Getötet von'), el('div', { class: 'list' }, itemList(p.topKilledBy, mobIcon))]),
      el('div', { class: 'card' }, [el('h3', {}, 'Meist gecraftet'), el('div', { class: 'list' }, itemList(p.topCrafted))]),
    ]),
  ]);
}

// ---------- Navigation ----------
const VIEWS = ['uebersicht', 'ranglisten', 'spieler', 'modpack', 'verlauf', 'crafting', 'wiki'];
function route() {
  if (!data) return;
  let [view, arg] = location.hash.slice(1).split('/');
  if (view === 'quests') view = 'modpack'; // Reiter heißt „Quests“, intern weiter „modpack“
  const current = VIEWS.includes(view) ? view : 'uebersicht';
  for (const v of VIEWS) $('#view-' + v).hidden = v !== current;
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === current));
  $('[data-nav="modpack"]').hidden = !data.modpack;
  if (current === 'ranglisten') renderRankings();
  if (current === 'modpack') renderModpack();
  if (current === 'verlauf') renderHistory();
  if (current === 'crafting') renderCrafting();
  if (current === 'wiki') renderWiki();
  if (current === 'spieler') renderPlayers(arg && decodeURIComponent(arg));
}
// Beim Blättern im Crafting-Reiter (Item anklicken) die Scrollposition behalten
let lastView = location.hash.slice(1).split('/')[0];
window.addEventListener('hashchange', () => {
  const view = location.hash.slice(1).split('/')[0];
  route();
  if (!(view === 'crafting' && lastView === 'crafting')) window.scrollTo({ top: 0 });
  lastView = view;
});

$('#search').addEventListener('input', (e) => {
  const match = findPlayer(e.target.value.trim());
  if (match) location.hash = playerLink(match.name);
  else if (!location.hash.startsWith('#spieler')) location.hash = '#spieler';
  else route();
});
$('#search').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const q = e.target.value.trim().toLowerCase();
  const hit = data.players.find((p) => p.name.toLowerCase().includes(q));
  if (hit) location.hash = playerLink(hit.name);
});

// ---------- Laden ----------
let loadTimer = 0;
async function load(first = false) {
  clearTimeout(loadTimer);
  try {
    // ?t= umgeht auch den Zwischenspeicher von GitHub Pages, damit neue Daten sofort ankommen
    const res = await fetch(`data/stats.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    data = await res.json();
    metrics = Object.fromEntries(data.metrics.map((m) => [m.key, m]));
    computeRanks();
    $('#demo-badge').hidden = !data.demo;
    $('#updated').textContent = 'Stand: ' + new Date(data.generatedAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
    fill($('#player-names'), data.players.map((p) => el('option', { value: p.name })));
    renderOverview(first);
    if (first) Intro.ready();
    route();
    SyncButton.init(data.syncEndpoint);
  } catch (err) {
    $('#updated').textContent = 'Daten konnten nicht geladen werden';
    if (first) Intro.ready();
    console.error(err);
  }
  loadTimer = setTimeout(load, (data?.refreshSeconds || 60) * 1000);
}

// ---------- Update-Button: startet über den Vermittler (cloudflare/worker.js) einen Sync ----------
// Die Seite selbst kennt kein GitHub-Token. Der Vermittler startet den Workflow, meldet ob gerade ein
// Sync läuft und erzwingt den Cooldown nach dem letzten Sync (Dauer legt der Vermittler fest) für alle Besucher.
const SyncButton = (() => {
  const btn = $('#sync-btn'), label = $('#sync-label');
  let api = '', st = null, skew = 0, clickedAt = 0, wasRunning = false, pollTimer = 0, tick = 0;
  const now = () => Date.now() + skew; // Uhrzeit des Vermittlers
  const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

  function render() {
    btn.classList.toggle('busy', Boolean(st?.running));
    if (!st) { btn.disabled = true; label.textContent = 'Update nicht erreichbar'; btn.title = 'Der Update-Dienst antwortet gerade nicht'; return; }
    if (st.running) {
      btn.disabled = true;
      label.textContent = `Sync läuft … ${st.startedAt ? mmss(now() - st.startedAt) : ''}`.trim();
      btn.title = 'Die neuesten Daten werden gerade vom Server geholt (dauert etwa 1–2 Minuten)';
    } else if (st.cooldownUntil > now()) {
      btn.disabled = true;
      label.textContent = `Wieder in ${mmss(st.cooldownUntil - now())}`;
      const min = Math.round((st.cooldownMs || 600000) / 60000);
      btn.title = `Nach jedem Sync gibt es ${min === 1 ? 'eine Minute' : `${min} Minuten`} Pause`;
    } else {
      btn.disabled = false;
      label.textContent = 'Update';
      btn.title = 'Neueste Daten vom Minecraft-Server holen';
    }
  }

  // Nach dem Sync die neuen Daten laden; GitHub Pages braucht manchmal ein paar Sekunden länger
  async function refreshData(tries = 6) {
    const before = data?.generatedAt;
    await load();
    if (data?.generatedAt === before && tries > 1) setTimeout(() => refreshData(tries - 1), 8000);
  }

  async function poll() {
    clearTimeout(pollTimer);
    try {
      const r = await fetch(`${api}/status`, { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      st = await r.json();
      skew = st.now - Date.now();
    } catch { st = null; }
    // Gerade geklickt, GitHub zeigt den Lauf aber noch nicht an → weiter als „läuft“ anzeigen
    if (st && !st.running && clickedAt && st.finishedAt < clickedAt && Date.now() - clickedAt < 120000) {
      Object.assign(st, { running: true, startedAt: clickedAt });
    }
    if (st && wasRunning && !st.running) { clickedAt = 0; refreshData(); }
    wasRunning = Boolean(st?.running);
    render();
    pollTimer = setTimeout(poll, st?.running ? 5000 : document.hidden ? 300000 : 60000);
  }

  btn.addEventListener('click', async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    clickedAt = Date.now();
    st = { ...st, running: true, startedAt: now(), cooldownUntil: null };
    wasRunning = true;
    render();
    try {
      const r = await fetch(`${api}/sync`, { method: 'POST', cache: 'no-store' });
      const body = await r.json().catch(() => ({}));
      if (r.status === 429) { clickedAt = 0; wasRunning = false; st = body; skew = body.now - Date.now(); }
    } catch { /* Status-Abfrage klärt es */ }
    setTimeout(poll, 3000);
  });

  document.addEventListener('visibilitychange', () => { if (!document.hidden && api) poll(); });

  return {
    init(endpoint) {
      const url = (endpoint || '').replace(/\/+$/, '');
      btn.hidden = !url;
      if (url === api) return;
      api = url;
      clearInterval(tick);
      clearTimeout(pollTimer);
      if (!url) return; // kein Vermittler eingetragen → Button bleibt unsichtbar
      tick = setInterval(() => { if (st) render(); }, 1000); // Sekunden-Anzeige weiterzählen
      poll();
    },
  };
})();

load(true);

// ---------- Mauszeiger: Spitzhacke schlägt beim Klick zu ----------
// Ein echter Mauszeiger lässt sich nicht animieren. Beim Klick wird er daher kurz ausgeblendet
// und an derselben Stelle schwingt eine gleich aussehende Spitzhacke um ihren Griff.
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const pick = document.createElement('div');
  pick.className = 'pick-swing';
  pick.setAttribute('aria-hidden', 'true');
  let timer = 0;
  const place = (e) => { pick.style.left = `${e.clientX - 4}px`; pick.style.top = `${e.clientY - 6}px`; };
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if (!pick.isConnected) document.body.append(pick);
    place(e);
    pick.classList.remove('go');
    void pick.offsetWidth; // Animation neu starten, auch bei schnellen Klicks hintereinander
    pick.classList.add('go');
    document.documentElement.classList.add('swinging');
    clearTimeout(timer);
    timer = setTimeout(() => { pick.classList.remove('go'); document.documentElement.classList.remove('swinging'); }, 260);
  });
  document.addEventListener('pointermove', (e) => { if (pick.classList.contains('go')) place(e); });
})();
