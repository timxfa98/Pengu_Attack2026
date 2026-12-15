// penguattack2026 Dashboard – lädt data/stats.json und rendert Übersicht, Ranglisten und Spielerprofile.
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
// Wer in welcher Kategorie vorne liegt, bekommt einen Titel
const AWARDS = [
  ['playTicks', 'Dauerzocker'], ['distanceCm', 'Weltenbummler'], ['minedTotal', 'Maulwurf'],
  ['placedTotal', 'Baumeister'], ['mobKills', 'Monsterjäger'], ['diamonds', 'Diamantenfinder'],
  ['elytraCm', 'Flugass'], ['logs', 'Holzfäller'], ['deaths', 'Pechvogel'], ['jumps', 'Känguru'],
  ['fishCaught', 'Angelprofi'], ['trades', 'Händlerseele'],
];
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
  name: (id) => id.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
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
function blockIcon(id) {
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
  return items.slice(0, n).map((b) => el('div', { class: 'list-row' }, [
    icon(b.id), el('span', { class: 'name' }, fmt.name(b.id)), el('span', { class: 'num' }, fmt.compact(b.count)),
  ]));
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

  fill($('#awards'), AWARDS.filter(([key]) => metrics[key]).map(([key, title]) => {
    const p = leaderOf(key);
    if (!p || !p.stats[key]) return null;
    return el('a', { class: 'card award', href: playerLink(p.name), style: `--accent:${color(key)}` }, [
      el('span', { class: 'avatar' }, [head(p.name), slot(tex(metrics[key].icon), 'sm')]),
      el('div', { class: 'text' }, [
        el('div', { class: 'title' }, title),
        el('div', { class: 'who' }, p.name),
        el('div', { class: 'what' }, `${value(key, p.stats[key])} ${metrics[key].label}`),
      ]),
    ]);
  }).filter(Boolean));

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

// ---------- Spieler ----------
function renderPlayers(name) {
  const query = $('#search').value.trim().toLowerCase();
  const selected = name ? findPlayer(name) : null;
  const visible = data.players.filter((p) => !query || p.name.toLowerCase().includes(query) || p === selected);

  fill($('#player-picker'), visible.length ? visible.map((p) => el('a', {
    class: `pick ${p === selected ? 'active' : ''}`, href: playerLink(p.name),
  }, [head(p.name), el('span', {}, p.name)])) : el('p', { class: 'empty' },
    data.players.length ? `Kein Spieler gefunden für „${query}“` : 'Noch keine Spieler auf dem Server gewesen.'));

  if (!selected) {
    fill($('#profile'), name ? el('p', { class: 'empty' }, `Spieler „${name}“ nicht gefunden.`) : []);
    return;
  }
  const p = selected;
  const n = data.players.length;
  const titles = AWARDS.filter(([key]) => metrics[key] && p.stats[key] > 0 && leaderOf(key) === p);
  const firsts = Object.keys(metrics).filter((k) => ranks[k][p.uuid] === 1 && p.stats[k] > 0).length;
  const share = (key) => Math.round((p.stats[key] / Math.max(data.totals.stats[key], 1)) * 100);
  const sub = (key) => `Platz ${ranks[key][p.uuid]} von ${n} · ${share(key)} % vom Server`;

  const body = el('img', { class: 'body', alt: '', src: `https://mc-heads.net/body/${encodeURIComponent(p.name)}/190` });
  body.onerror = () => { body.onerror = null; body.src = 'https://mc-heads.net/body/MHF_Steve/190'; };

  fill($('#profile'), [
    el('div', { class: 'card profile-head' }, [
      body,
      el('div', {}, [
        el('h2', {}, p.name),
        el('p', { class: 'muted' }, `Zuletzt aktiv ${fmt.ago(p.lastSeen)} · ${p.stats.sessions} Logins · ${p.stats.advancements} Fortschritte`),
        el('div', { class: 'badges' }, [
          firsts ? el('span', { class: 'pbadge', style: '--accent:var(--gold)' }, [tex('item/gold_ingot'), `${firsts}× Platz 1`]) : null,
          ...titles.map(([key, title]) => el('span', { class: 'pbadge', style: `--accent:${color(key)}` }, [tex(metrics[key].icon), title])),
        ]),
      ]),
    ]),
    el('div', { class: 'profile-kpis' }, ['playTicks', 'distanceCm', 'minedTotal', 'placedTotal'].map((k) => kpiBig(k, p.stats[k], sub(k)))),
    el('section', {}, [el('div', { class: 'groups' }, groupCards(p.stats, p))]),
    el('section', { class: 'grid-3' }, [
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
const VIEWS = ['uebersicht', 'ranglisten', 'spieler'];
function route() {
  if (!data) return;
  const [view, arg] = location.hash.slice(1).split('/');
  const current = VIEWS.includes(view) ? view : 'uebersicht';
  for (const v of VIEWS) $('#view-' + v).hidden = v !== current;
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === current));
  if (current === 'ranglisten') renderRankings();
  if (current === 'spieler') renderPlayers(arg && decodeURIComponent(arg));
}
window.addEventListener('hashchange', () => { route(); window.scrollTo({ top: 0 }); });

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
async function load(first = false) {
  try {
    const res = await fetch('data/stats.json', { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    data = await res.json();
    metrics = Object.fromEntries(data.metrics.map((m) => [m.key, m]));
    computeRanks();
    $('#demo-badge').hidden = !data.demo;
    $('#updated').textContent = 'Stand: ' + new Date(data.generatedAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
    fill($('#player-names'), data.players.map((p) => el('option', { value: p.name })));
    renderOverview(first);
    route();
  } catch (err) {
    $('#updated').textContent = 'Daten konnten nicht geladen werden';
    console.error(err);
  }
  setTimeout(load, (data?.refreshSeconds || 60) * 1000);
}
load(true);
