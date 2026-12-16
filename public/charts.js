// Reiter „Verlauf“: Wochenzahlen, Server-Wachstum als Linie und Spielzeit pro Tag als gestapelte Balken.
// Daten: data.timeline (ein Messpunkt höchstens alle 30 Minuten, siehe lib/history.js).

// Kategorische Farben für dunklen Hintergrund – in fester Reihenfolge, geprüft auf Farbsehschwächen
const SERIES = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
const OTHER = '#5d6470';
const DAY = 86400000;
const SVGNS = 'http://www.w3.org/2000/svg';

function svg(tag, attrs = {}, children = []) {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v);
  for (const c of [children].flat()) if (c) n.append(c);
  return n;
}

const chartState = { metric: 'playTicks', range: 30, table: false };
const TL_LABELS = {
  playTicks: 'Spielzeit', minedTotal: 'Blöcke abgebaut', placedTotal: 'Blöcke platziert',
  distanceCm: 'Strecke', mobKills: 'Mobs besiegt', deaths: 'Tode',
};
const tlIndex = (key) => data.timelineKeys.indexOf(key);
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const dayLabel = (t) => new Date(t).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
const shortDate = (t) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });

// Wert eines Spielers (oder der Summe) zum Zeitpunkt t: letzter Messpunkt davor
function valueAt(t, ki, uuid) {
  const tl = data.timeline;
  let lo = 0, hi = tl.length - 1, hit = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (tl[mid].t <= t) { hit = mid; lo = mid + 1; } else hi = mid - 1; }
  const pt = tl[Math.max(hit, 0)];
  return uuid ? (pt.p[uuid]?.[ki] || 0) : pt.s[ki];
}

// Zuwachs pro Tag je Spieler für die letzten n Tage
function dailyDeltas(key, days) {
  const ki = tlIndex(key);
  const today = startOfDay(Date.now());
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const from = today - i * DAY;
    const to = from + DAY;
    const per = {};
    for (const p of data.players) per[p.uuid] = Math.max(0, valueAt(to - 1, ki, p.uuid) - valueAt(from - 1, ki, p.uuid));
    out.push({ day: from, per });
  }
  return out;
}

// ---------- Kennzahlen der letzten 7 Tage ----------
function weekTiles() {
  const now = Date.now();
  const ago = now - 7 * DAY;
  const delta = (key) => valueAt(now, tlIndex(key)) - valueAt(ago, tlIndex(key));
  const active = data.players.filter((p) => valueAt(now, 0, p.uuid) - valueAt(ago, 0, p.uuid) > 0).length;
  return el('div', { class: 'hero-kpis' }, [
    kpiBig('playTicks', delta('playTicks'), 'in den letzten 7 Tagen', false),
    kpiBig('minedTotal', delta('minedTotal'), 'in den letzten 7 Tagen', false),
    kpiBig('distanceCm', delta('distanceCm'), 'in den letzten 7 Tagen', false),
    el('div', { class: 'card kpi-big', style: '--accent:var(--emerald)' }, [
      el('div', { class: 'top' }, [el('span', { class: 'label' }, 'Aktive Spieler'), slot(tex(metrics.sessions.icon))]),
      el('div', { class: 'value' }, `${active} von ${data.players.length}`),
      el('div', { class: 'sub' }, 'haben in den letzten 7 Tagen gespielt'),
    ]),
  ]);
}

// ---------- Hilfen für Achsen ----------
function niceTicks(max, count = 4) {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const ticks = [];
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(v);
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}
function axisValue(key, v) {
  if (key === 'playTicks') return `${fmt.num(v / 72000)} h`;
  if (key === 'distanceCm') return `${fmt.num(v / 1e5)} km`;
  return fmt.compact(v);
}
function exactValue(key, v) {
  if (key === 'playTicks') return fmt.time(v);
  if (key === 'distanceCm') return fmt.dist(v);
  return fmt.num(v);
}

// Tooltip im Minecraft-Stil (gleiches Element wie die übrigen Tooltips)
function showChartTip(x, y, content) {
  fill(tipBox, content);
  tipBox.hidden = false;
  tipTarget = null;
  placeTip(x, y);
}

// ---------- Linie: Server-Wachstum ----------
function lineChart(width) {
  const key = chartState.metric;
  const ki = tlIndex(key);
  const now = Date.now();
  const from = chartState.range ? now - chartState.range * DAY : data.timeline[0].t;
  const pts = data.timeline.filter((p) => p.t >= from);
  if (pts.length < 2) return el('p', { class: 'empty' }, 'Noch zu wenige Messpunkte – der Verlauf füllt sich mit jedem Abruf.');
  const H = 260, m = { l: 56, r: 16, t: 12, b: 28 };
  const w = width - m.l - m.r, h = H - m.t - m.b;
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
  const maxV = pts[pts.length - 1].s[ki];
  // Untergrenze auf einen runden Wert abrunden, damit die Achse glatte Zahlen zeigt
  // Achse in Anzeigeeinheiten (Stunden, km) runden, nicht in Ticks oder Zentimetern
  const unit = key === 'playTicks' ? 72000 : key === 'distanceCm' ? 1e5 : 1;
  const span = niceTicks((maxV - pts[0].s[ki]) / unit || 1);
  const step = (span[1] - span[0]) * unit;
  const minV = Math.floor(pts[0].s[ki] / step) * step;
  const ticks = niceTicks((maxV - minV) / unit || 1).map((v) => v * unit);
  const top = minV + ticks[ticks.length - 1];
  const X = (t) => m.l + ((t - t0) / Math.max(1, t1 - t0)) * w;
  const Y = (v) => m.t + h - ((v - minV) / Math.max(1, top - minV)) * h;
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.s[ki]).toFixed(1)}`).join('');
  const area = `${line}L${X(t1).toFixed(1)},${m.t + h}L${X(t0).toFixed(1)},${m.t + h}Z`;
  const days = Math.max(1, Math.round((t1 - t0) / DAY));
  const every = Math.ceil(days / Math.max(2, Math.floor(w / 70)));
  const xTicks = [];
  for (let d = startOfDay(t0) + DAY; d <= t1; d += DAY * every) xTicks.push(d);

  const cross = svg('line', { y1: m.t, y2: m.t + h, stroke: 'rgba(255,255,255,.35)', 'stroke-width': 1, visibility: 'hidden' });
  const dot = svg('circle', { r: 5, fill: SERIES[0], stroke: '#15181d', 'stroke-width': 2, visibility: 'hidden' });
  const hit = svg('rect', { x: m.l, y: m.t, width: w, height: h, fill: 'transparent' });
  const chart = svg('svg', { viewBox: `0 0 ${width} ${H}`, width, height: H, class: 'chart', role: 'img', 'aria-label': `${TL_LABELS[key]} des Servers im Zeitverlauf` }, [
    ...ticks.map((tv) => svg('g', {}, [
      svg('line', { x1: m.l, x2: m.l + w, y1: Y(minV + tv), y2: Y(minV + tv), stroke: 'rgba(255,255,255,.06)' }),
      svg('text', { x: m.l - 8, y: Y(minV + tv) + 4, 'text-anchor': 'end', class: 'axis' }, axisValue(key, minV + tv)),
    ])),
    ...xTicks.map((d) => svg('text', { x: X(d), y: H - 8, 'text-anchor': 'middle', class: 'axis' }, shortDate(d))),
    svg('path', { d: area, fill: SERIES[0], opacity: 0.12 }),
    svg('path', { d: line, fill: 'none', stroke: SERIES[0], 'stroke-width': 2, 'stroke-linejoin': 'round' }),
    cross, dot, hit,
  ]);
  // Fadenkreuz mit Tooltip
  hit.addEventListener('pointermove', (e) => {
    const r = chart.getBoundingClientRect();
    const t = t0 + ((e.clientX - r.left) * (width / r.width) - m.l) / w * (t1 - t0);
    let best = pts[0];
    for (const p of pts) if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
    const x = X(best.t), y = Y(best.s[ki]);
    cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', x); dot.setAttribute('cy', y); dot.setAttribute('visibility', 'visible');
    showChartTip(e.clientX, e.clientY, [T.title(exactValue(key, best.s[ki])), T.line(`${TL_LABELS[key]} gesamt`), el('div', { class: 'tip-when' }, fmt.dateTime(best.t))]);
  });
  hit.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); hideTip(); });
  return chart;
}

// ---------- Gestapelte Balken: Spielzeit pro Tag ----------
function stackData(days) {
  const deltas = dailyDeltas('playTicks', days);
  const totals = {};
  for (const d of deltas) for (const [u, v] of Object.entries(d.per)) totals[u] = (totals[u] || 0) + v;
  // Höchstens 7 eigene Farben, der Rest wird zu „Andere“ – Farbe folgt dem Spieler, nicht dem Rang
  const active = data.players.filter((p) => totals[p.uuid] > 0);
  const order = [...data.players].sort((a, b) => b.stats.playTicks - a.stats.playTicks);
  const named = active.sort((a, b) => totals[b.uuid] - totals[a.uuid]).slice(0, active.length > 8 ? 7 : 8);
  const series = named.map((p) => ({ uuid: p.uuid, name: p.name, color: SERIES[order.indexOf(p) % SERIES.length] }));
  const rest = active.filter((p) => !named.includes(p));
  if (rest.length) series.push({ uuid: null, name: `Andere (${rest.length})`, color: OTHER, members: rest.map((p) => p.uuid) });
  const rows = deltas.map((d) => ({ day: d.day, values: series.map((s) => (s.members ? s.members.reduce((a, u) => a + d.per[u], 0) : d.per[s.uuid])) }));
  return { series, rows };
}

function barChart(width, { series, rows }) {
  const H = 260, m = { l: 48, r: 12, t: 12, b: 28 };
  const w = width - m.l - m.r, h = H - m.t - m.b;
  const max = Math.max(...rows.map((r) => r.values.reduce((a, b) => a + b, 0)), 1200);
  // Achse in ganzen Stunden (oder Minuten bei wenig Spielzeit)
  const unit = max >= 72000 ? 72000 : 1200;
  const ticks = niceTicks(max / unit).map((v) => v * unit);
  const top = ticks[ticks.length - 1];
  const Y = (v) => m.t + h - (v / top) * h;
  const slot = w / rows.length;
  const bw = Math.max(6, Math.min(34, slot * 0.62));
  const g = [];
  rows.forEach((r, i) => {
    const x = m.l + i * slot + (slot - bw) / 2;
    let acc = 0;
    const segs = r.values.map((v, si) => ({ v, si })).filter((s) => s.v > 0);
    segs.forEach((s, k) => {
      const y0 = Y(acc), y1 = Y(acc + s.v);
      acc += s.v;
      const gap = k ? 2 : 0; // 2px Abstand zwischen Segmenten
      const hgt = Math.max(1, y0 - y1 - gap);
      const isTop = k === segs.length - 1;
      const rad = isTop ? Math.min(4, hgt / 2, bw / 2) : 0;
      // Nur das oberste Segment bekommt runde Ecken
      const d = `M${x},${y0 - gap}V${y1 + rad}Q${x},${y1} ${x + rad},${y1}H${x + bw - rad}Q${x + bw},${y1} ${x + bw},${y1 + rad}V${y0 - gap}Z`;
      const seg = svg('path', { d, fill: series[s.si].color, class: 'bar-seg' });
      const target = svg('rect', { x: x - (slot - bw) / 2, y: y1 - 2, width: slot, height: Math.max(8, y0 - y1 + 4), fill: 'transparent' });
      const show = (e) => showChartTip(e.clientX, e.clientY, [
        T.title(series[s.si].name, series[s.si].color),
        T.line(`${fmt.hours(s.v)} gespielt`),
        T.line(`Alle zusammen: ${fmt.hours(r.values.reduce((a, b) => a + b, 0))}`, 'muted'),
        el('div', { class: 'tip-when' }, dayLabel(r.day)),
      ]);
      target.addEventListener('pointermove', show);
      target.addEventListener('pointerleave', hideTip);
      g.push(seg, target);
    });
  });
  const every = Math.ceil(rows.length / Math.max(2, Math.floor(w / 56)));
  return svg('svg', { viewBox: `0 0 ${width} ${H}`, width, height: H, class: 'chart', role: 'img', 'aria-label': 'Spielzeit pro Tag, nach Spieler gestapelt' }, [
    ...ticks.map((tv) => svg('g', {}, [
      svg('line', { x1: m.l, x2: m.l + w, y1: Y(tv), y2: Y(tv), stroke: 'rgba(255,255,255,.06)' }),
      svg('text', { x: m.l - 8, y: Y(tv) + 4, 'text-anchor': 'end', class: 'axis' }, tv ? fmt.hours(tv) : '0'),
    ])),
    ...rows.map((r, i) => (i % every ? null : svg('text', { x: m.l + i * slot + slot / 2, y: H - 8, 'text-anchor': 'middle', class: 'axis' }, shortDate(r.day)))),
    ...g,
  ]);
}

function stackTable({ series, rows }) {
  return el('div', { class: 'table-wrap' }, el('table', { class: 'data-table' }, [
    el('thead', {}, el('tr', {}, [el('th', {}, 'Tag'), ...series.map((s) => el('th', {}, s.name)), el('th', {}, 'Gesamt')])),
    el('tbody', {}, [...rows].reverse().map((r) => el('tr', {}, [
      el('td', {}, dayLabel(r.day)),
      ...r.values.map((v) => el('td', {}, v ? fmt.hours(v) : '–')),
      el('td', {}, fmt.hours(r.values.reduce((a, b) => a + b, 0))),
    ]))),
  ]));
}

// ---------- Reiter rendern ----------
function renderHistory() {
  const root = $('#verlauf');
  if (!data.timeline || data.timeline.length < 2) {
    fill(root, el('p', { class: 'empty' }, 'Der Verlauf wird ab jetzt aufgezeichnet – nach ein paar Abrufen erscheinen hier die ersten Diagramme.'));
    return;
  }
  const chip = (label, active, onclick) => el('button', { class: `chip ${active ? 'active' : ''}`, onclick }, label);
  const lineBox = el('div', { class: 'chart-box' });
  const barBox = el('div', { class: 'chart-box' });
  const stack = stackData(14);
  fill(root, [
    data.demo ? el('p', { class: 'demo-note' }, 'Beispieldaten (simuliert) – auf dem echten Server füllt sich der Verlauf mit jedem Abruf.') : null,
    weekTiles(),
    el('section', {}, [
      el('div', { class: 'section-head' }, [el('h2', {}, 'Server-Wachstum'), el('p', {}, 'Alle Spieler zusammen, über die Zeit')]),
      el('div', { class: 'card' }, [
        el('div', { class: 'chart-filters' }, [
          el('div', { class: 'chips' }, Object.entries(TL_LABELS).map(([k, l]) => chip(l, chartState.metric === k, () => { chartState.metric = k; renderHistory(); }))),
          el('div', { class: 'chips' }, [[7, '7 Tage'], [30, '30 Tage'], [0, 'Alles']].map(([d, l]) => chip(l, chartState.range === d, () => { chartState.range = d; renderHistory(); }))),
        ]),
        lineBox,
      ]),
    ]),
    el('section', {}, [
      el('div', { class: 'section-head' }, [el('h2', {}, 'Spielzeit pro Tag'), el('p', {}, 'Letzte 14 Tage, nach Spieler')]),
      el('div', { class: 'card' }, [
        el('div', { class: 'chart-filters' }, [
          el('div', { class: 'legend' }, stack.series.map((s) => el('span', { class: 'legend-item' }, [el('i', { style: `background:${s.color}` }), s.name]))),
          chip(chartState.table ? 'Diagramm' : 'Tabelle', false, () => { chartState.table = !chartState.table; renderHistory(); }),
        ]),
        chartState.table ? stackTable(stack) : barBox,
      ]),
    ]),
  ]);
  const draw = () => {
    if (lineBox.isConnected) fill(lineBox, lineChart(Math.max(280, lineBox.clientWidth)));
    if (barBox.isConnected) fill(barBox, barChart(Math.max(280, barBox.clientWidth), stack));
  };
  draw();
  if (!renderHistory.observer) {
    renderHistory.observer = new ResizeObserver(() => { if (!$('#view-verlauf').hidden) renderHistory.redraw?.(); });
    renderHistory.observer.observe(root);
  }
  renderHistory.redraw = draw;
}
