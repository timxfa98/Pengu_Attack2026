// Reiter „Crafting“: alle Items mit Werkbank-Rezept, Suche, und das Rezept in einer Werkbank wie im Spiel.
// Daten: data/modpack/*.json (erzeugt von scripts/extract.js aus Vanilla und den Mod-Jars des Servers).
// Stellt außerdem Symbole, Werkbank und Rezeptansichten für das Wiki bereit (MP.*).

const MP = {
  base: 'data/modpack/',
  ready: null,
  // Lädt alle Daten einmal und baut die Nachschlage-Tabellen
  load() {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      const get = async (name) => {
        const res = await fetch(this.base + name, { cache: 'no-cache' });
        if (!res.ok) throw new Error(`${name}: ${res.status}`);
        return res.json();
      };
      const [meta, items, recipes] = await Promise.all([get('meta.json'), get('items.json'), get('recipes.json')]);
      this.meta = meta;
      this.items = items.items;
      this.tex = items.tex;
      this.ings = recipes.ings;
      this.crafting = recipes.crafting.map(([id, out, count, w, h, grid]) => ({ id, out, count, w, h, grid, shapeless: !w }));
      this.other = recipes.other.map(([id, type, inputs, outs]) => ({ id, type, inputs, outs }));
      this.mods = Object.fromEntries(meta.mods.map((m) => [m.id, m]));
      // Namensräume ohne eigene Mod-Datei (z. B. kubejs) bekommen eine einfache Mod-Seite
      for (const [, ns] of Object.values(this.items)) {
        if (!this.mods[ns]) this.mods[ns] = { id: ns, name: this.modName(ns), version: '', authors: '', description: '', items: 0 };
        if (!meta.mods.includes(this.mods[ns])) this.mods[ns].items++;
      }
      this.byOut = new Map();
      for (const r of this.crafting) (this.byOut.get(r.out) || this.byOut.set(r.out, []).get(r.out)).push(r);
      this.otherByOut = new Map();
      for (const r of this.other) for (const [o] of r.outs) (this.otherByOut.get(o) || this.otherByOut.set(o, []).get(o)).push(r);
      // Wo wird ein Item als Zutat verwendet?
      this.usedIn = new Map();
      const addUse = (item, r) => (this.usedIn.get(item) || this.usedIn.set(item, new Set()).get(item)).add(r);
      for (const r of [...this.crafting, ...this.other]) {
        for (const g of r.grid || r.inputs) if (g >= 0) for (const item of this.ings[g].i) addUse(item, r);
      }
      // Tags pro Item
      this.tagsOf = new Map();
      for (const ing of this.ings) if (ing.t) for (const item of ing.i) (this.tagsOf.get(item) || this.tagsOf.set(item, new Set()).get(item)).add(ing.t);
      this.allItems = Object.keys(this.items).sort((a, b) => this.name(a).localeCompare(this.name(b), 'de'));
      this.craftable = [...this.byOut.keys()].filter((id) => this.items[id]).sort((a, b) => this.name(a).localeCompare(this.name(b), 'de'));
      return this;
    })();
    this.ready.catch(() => { this.ready = null; });
    return this.ready;
  },

  name(id) { return this.items[id]?.[0] || id.split(':').pop().replace(/_/g, ' '); },
  modOf(id) { return this.items[id]?.[1] || id.split(':')[0]; },
  modName(ns) { return this.mods[ns]?.name || (ns === 'minecraft' ? 'Minecraft' : ns.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())); },

  // Item-Symbol: flache Textur(en) oder isometrischer Block aus drei Seiten
  icon(id, cls = '') {
    const ic = this.items[id]?.[2];
    const url = (i) => `url("${this.base}tex/${this.tex[i]}")`;
    if (ic && !Array.isArray(ic) && ic.c) {
      const [t, l, r] = ic.c;
      return el('span', { class: `mi cube ${cls}` }, [
        // Eingefärbte Blöcke (z. B. Laub) wie im Spiel: Graustufen-Textur × Farbe
        ...[['top', t], ['left', l], ['right', r]].map(([k, i]) => el('i', { class: k, style: `background-image:${url(i)}${ic.k ? `;${tintStyle(url(i), ic.k, '100% auto', 'top')}` : ''}` })),
      ]);
    }
    // Ausschnitt aus einer größeren Textur (Schild, Truhe, Bett, Banner, Köpfe …)
    if (ic && !Array.isArray(ic) && ic.p) {
      const S = Math.max(ic.w, ic.h), ox = (S - ic.w) / 2, oy = (S - ic.h) / 2;
      const pct = (v) => `${((v / S) * 100).toFixed(3)}%`;
      return el('span', { class: `mi crop ${cls}` }, ic.p.map(([t, x, y, w, h, dx, dy, tw, th]) => el('i', {
        style: [
          `left:${pct(ox + dx)};top:${pct(oy + dy)};width:${pct(w)};height:${pct(h)}`,
          `background-image:${url(t)};background-size:${(tw / w) * 100}% ${(th / h) * 100}%`,
          `background-position:${tw > w ? (x / (tw - w)) * 100 : 0}% ${th > h ? (y / (th - h)) * 100 : 0}%`,
          ic.t ? tintStyle(url(t), ic.t, `${(tw / w) * 100}% ${(th / h) * 100}%`, `${tw > w ? (x / (tw - w)) * 100 : 0}% ${th > h ? (y / (th - h)) * 100 : 0}%`) : '',
        ].join(';'),
      })));
    }
    if (Array.isArray(ic) && ic.length) {
      return el('span', { class: `mi ${cls}` }, ic.map((l) => (Array.isArray(l)
        ? el('i', { style: `background-image:${url(l[0])};${tintStyle(url(l[0]), l[1], '100% auto', 'top')}` })
        : el('i', { style: `background-image:${url(l)}` }))));
    }
    // Ohne Textur: Anfangsbuchstabe als Platzhalter
    return el('span', { class: `mi none ${cls}` }, this.name(id).slice(0, 1).toUpperCase());
  },

  // Tooltip wie im Spiel: Name, Mod blau-kursiv, ID grau
  itemTip(id, extra = []) {
    return [T.title(this.name(id), '#fff'), ...extra, T.line(id, 'muted'), el('div', { class: 'tip-mod' }, this.modName(this.modOf(id)))];
  },

  typeName(type) {
    const known = {
      'minecraft:smelting': 'Ofen', 'minecraft:blasting': 'Schmelzofen', 'minecraft:smoking': 'Räucherofen',
      'minecraft:campfire_cooking': 'Lagerfeuer', 'minecraft:stonecutting': 'Steinsäge', 'minecraft:smithing_transform': 'Schmiedetisch',
      'minecraft:smithing_trim': 'Schmiedetisch (Rüstungsbesatz)', 'minecraft:crafting_shaped': 'Werkbank', 'minecraft:crafting_shapeless': 'Werkbank',
    };
    if (known[type]) return known[type];
    const [ns, p] = type.split(':');
    const label = p.split('/').pop().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    return `${label} (${this.modName(ns)})`;
  },
};

// Eingefärbte Textur wie im Spiel: Graustufen × Farbe, Form über die Textur als Maske
function tintStyle(url, color, size, pos) {
  return `background-color:${color};background-blend-mode:multiply;-webkit-mask-image:${url};mask-image:${url};-webkit-mask-size:${size};mask-size:${size};-webkit-mask-position:${pos};mask-position:${pos};-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat`;
}

// ---------- Werkbank ----------
// Zutaten mit mehreren Möglichkeiten (Tags) wechseln wie in JEI im Sekundentakt
let cycleTick = 0;
setInterval(() => {
  cycleTick++;
  document.querySelectorAll('[data-cycle]').forEach((node) => node._cycle?.(cycleTick));
}, 1200);

function itemSlot(id, { count = 1, big = false, onclick } = {}) {
  const node = el('span', { class: `mc-slot ${big ? 'big' : ''}` }, [MP.icon(id), count > 1 ? el('b', { class: 'count' }, count) : null]);
  tip(node, () => MP.itemTip(id));
  node.addEventListener('click', onclick || (() => openItem(id)));
  return node;
}

// Slot mit einer Zutat (evtl. mehreren wechselnden Items)
function ingSlot(g) {
  if (g < 0 || g == null) return el('span', { class: 'mc-slot' });
  const ing = MP.ings[g];
  const list = ing.i.filter((i) => MP.items[i]);
  if (!list.length) return el('span', { class: 'mc-slot' });
  const node = el('span', { class: 'mc-slot', 'data-cycle': list.length > 1 ? '1' : null });
  let current = list[0];
  const show = (tick) => { current = list[tick % list.length]; fill(node, MP.icon(current)); };
  node._cycle = show;
  show(cycleTick);
  tip(node, () => MP.itemTip(current, ing.t ? [T.line(`Beliebig aus #${ing.t}`, 'tip-tag'), T.line(`${list.length} Möglichkeiten`, 'muted')] : []));
  node.addEventListener('click', () => openItem(current));
  return node;
}

function craftingTable(r) {
  const cells = [];
  if (r.shapeless) {
    for (let i = 0; i < 9; i++) cells.push(ingSlot(r.grid[i] ?? -1));
  } else {
    // Geformte Rezepte oben links ausrichten, wie im Spiel
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) cells.push(ingSlot(x < r.w && y < r.h ? r.grid[y * r.w + x] : -1));
  }
  return el('div', { class: 'mc-window' }, [
    el('div', { class: 'mc-window-title' }, ['Werkbank', r.shapeless ? el('span', { class: 'shapeless', title: 'Formloses Rezept – Anordnung egal' }, '⤨ formlos') : null]),
    el('div', { class: 'mc-craft' }, [
      el('div', { class: 'mc-grid' }, cells),
      el('span', { class: 'mc-arrow', 'aria-hidden': 'true' }),
      itemSlot(r.out, { count: r.count, big: true }),
    ]),
    el('div', { class: 'mc-recipe-id' }, r.id),
  ]);
}

// Andere Rezeptarten (Ofen, Maschinen …): Zutaten → Ergebnis
function otherRecipe(r) {
  return el('div', { class: 'mc-window small' }, [
    el('div', { class: 'mc-window-title' }, MP.typeName(r.type)),
    el('div', { class: 'mc-craft' }, [
      el('div', { class: 'mc-row' }, r.inputs.map(ingSlot)),
      el('span', { class: 'mc-arrow', 'aria-hidden': 'true' }),
      el('div', { class: 'mc-row' }, r.outs.map(([id, c]) => itemSlot(id, { count: c }))),
    ]),
  ]);
}

// Rezepte eines Items mit Blätterfunktion, falls es mehrere gibt
function recipePager(list) {
  let i = 0;
  const box = el('div', { class: 'recipe-pager' });
  const draw = () => fill(box, [
    craftingTable(list[i]),
    list.length > 1 ? el('div', { class: 'pager' }, [
      el('button', { class: 'chip', onclick: () => { i = (i + list.length - 1) % list.length; draw(); }, 'aria-label': 'Vorheriges Rezept' }, '‹'),
      el('span', {}, `Rezept ${i + 1} von ${list.length}`),
      el('button', { class: 'chip', onclick: () => { i = (i + 1) % list.length; draw(); }, 'aria-label': 'Nächstes Rezept' }, '›'),
    ]) : null,
  ]);
  draw();
  return box;
}

// Liste von Items als Slot-Raster (z. B. „Verwendet für“), lädt bei vielen Items stückweise nach
function itemGrid(ids, step = 120) {
  const grid = el('div', { class: 'slot-grid' });
  const box = el('div', {}, grid);
  let shown = 0;
  const more = () => {
    grid.append(...ids.slice(shown, shown + step).map((id) => itemSlot(id)));
    shown = Math.min(ids.length, shown + step);
    box.querySelector('.more')?.remove();
    if (shown < ids.length) box.append(el('button', { class: 'chip more', onclick: more }, `Mehr anzeigen (${(ids.length - shown).toLocaleString('de-DE')} weitere)`));
  };
  more();
  return box;
}

// ---------- Reiter ----------
const craftState = { q: '', limit: 240, cat: 'craft' };
// Filter-Knöpfe: Gesamtlisten und Kategorien (Kategorie kommt aus den Item-Tags, siehe lib/collector.js)
const CRAFT_FILTERS = [
  ['all', 'Alle Items'], ['craft', 'Craftbar'], ['b', 'Blöcke'], ['t', 'Werkzeuge'], ['w', 'Waffen'],
  ['a', 'Rüstung'], ['f', 'Nahrung'], ['m', 'Materialien'], ['i', 'Sonstiges'],
];
const craftSource = (cat) => (cat === 'all' ? MP.allItems : cat === 'craft' ? MP.craftable : MP.allItems.filter((id) => MP.items[id][3] === cat));
const openItem = (id) => { location.hash = `#crafting/${encodeURIComponent(id)}`; };

function itemDetail(id) {
  const recipes = MP.byOut.get(id) || [];
  const others = MP.otherByOut.get(id) || [];
  const uses = [...new Set([...(MP.usedIn.get(id) || [])].flatMap((r) => (r.out ? [r.out] : r.outs.map((o) => o[0]))))].filter((x) => MP.items[x] && x !== id);
  return el('div', { class: 'item-detail' }, [
    el('div', { class: 'item-head' }, [
      el('span', { class: 'mc-slot big' }, MP.icon(id)),
      el('div', {}, [
        el('h2', {}, MP.name(id)),
        el('div', { class: 'muted small' }, [id, ' · ', el('a', { href: `#wiki/mod/${MP.modOf(id)}` }, MP.modName(MP.modOf(id)))]),
      ]),
      el('a', { class: 'chip wiki-link', href: `#wiki/item/${encodeURIComponent(id)}` }, 'Im Wiki ansehen'),
    ]),
    recipes.length ? recipePager(recipes) : el('p', { class: 'empty' }, 'Kein Werkbank-Rezept – dieses Item entsteht anders (siehe unten) oder wird gefunden.'),
    others.length ? el('div', { class: 'detail-block' }, [el('h3', {}, 'Weitere Herstellung'), el('div', { class: 'other-recipes' }, others.slice(0, 12).map(otherRecipe))]) : null,
    uses.length ? el('div', { class: 'detail-block' }, [el('h3', {}, `Verwendet für (${uses.length})`), itemGrid(uses, 60)]) : null,
  ]);
}

function craftList() {
  const q = craftState.q.trim().toLowerCase();
  const terms = q.split(/\s+/).filter(Boolean);
  // Suche in Name, ID und Mod-Name; „@mod“ filtert nach Mod wie in JEI
  const source = craftSource(craftState.cat);
  const list = source.filter((id) => {
    if (!terms.length) return true;
    const hay = `${MP.name(id)} ${id} ${MP.modName(MP.modOf(id))}`.toLowerCase();
    return terms.every((t) => (t.startsWith('@') ? MP.modName(MP.modOf(id)).toLowerCase().includes(t.slice(1)) || MP.modOf(id).includes(t.slice(1)) : hay.includes(t)));
  });
  // Beste Treffer zuerst: exakter Name, dann Name beginnt mit dem Suchwort, dann der Rest
  if (terms.length) {
    const rank = (id) => { const nm = MP.name(id).toLowerCase(); return nm === q ? 0 : nm.startsWith(terms[0]) ? 1 : nm.split(/[\s-]+/).some((w) => w.startsWith(terms[0])) ? 2 : 3; };
    list.sort((a, b) => rank(a) - rank(b));
  }
  return list;
}

function renderCraftGrid(box, countNode) {
  const list = craftList();
  countNode.textContent = `${list.length.toLocaleString('de-DE')} Items`;
  fill(box, list.length ? [
    el('div', { class: 'slot-grid' }, list.slice(0, craftState.limit).map((id) => itemSlot(id))),
    list.length > craftState.limit ? el('button', { class: 'chip more', onclick: () => { craftState.limit += 480; renderCraftGrid(box, countNode); } }, `Mehr anzeigen (${(list.length - craftState.limit).toLocaleString('de-DE')} weitere)`) : null,
  ] : el('p', { class: 'empty' }, 'Nichts gefunden. Tipp: Teile des Namens, die ID oder @mod (z. B. @create) eingeben.'));
}

async function renderCrafting() {
  const root = $('#crafting');
  const sel = decodeURIComponent(location.hash.split('/').slice(1).join('/') || '');
  if (!MP.meta) fill(root, el('p', { class: 'empty' }, 'Lade Rezepte …'));
  try {
    await MP.load();
  } catch {
    fill(root, el('p', { class: 'empty' }, 'Die Rezeptdaten werden gerade erzeugt – bitte später nochmal vorbeischauen.'));
    return;
  }
  // Suche und Raster nur einmal aufbauen, damit Eingabe und Scrollposition erhalten bleiben
  if (!root.querySelector('.craft-layout')) {
    const input = el('input', { type: 'search', placeholder: 'Item suchen … (Name, ID oder @mod)', value: craftState.q, autocomplete: 'off', 'aria-label': 'Item suchen' });
    // Filter-Knöpfe mit Anzahl; leere Kategorien (z. B. ohne passende Tags) werden ausgeblendet
    const scope = el('div', { class: 'chips scope' }, CRAFT_FILTERS.map(([v, l]) => [v, l, craftSource(v).length]).filter(([v, , n]) => n || v === 'all' || v === 'craft').map(([v, l, n]) =>
      el('button', { class: `chip ${craftState.cat === v ? 'active' : ''}`, onclick: (e) => { craftState.cat = v; craftState.limit = 240; scope.querySelectorAll('.chip').forEach((b) => b.classList.toggle('active', b === e.currentTarget)); renderCraftGrid(grid, count); } }, [l, el('span', { class: 'chip-n' }, n.toLocaleString('de-DE'))])));
    const count = el('span', { class: 'muted small' });
    const grid = el('div', { class: 'craft-grid' });
    let timer;
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { craftState.q = input.value; craftState.limit = 240; renderCraftGrid(grid, count); }, 150); });
    const m = MP.meta;
    fill(root, [
      el('div', { class: 'section-head' }, [
        el('h2', {}, 'Crafting'),
        el('p', {}, `${MP.craftable.length.toLocaleString('de-DE')} von ${MP.allItems.length.toLocaleString('de-DE')} Items mit Werkbank-Rezept · Minecraft ${m.mc}${m.loader ? ` · ${m.loader}` : ''} · ${m.mods.length} Mods`),
      ]),
      el('div', { class: 'craft-layout' }, [
        el('div', { class: 'card craft-browser' }, [el('div', { class: 'craft-tools' }, [el('label', { class: 'craft-search' }, input), count]), scope, grid]),
        el('aside', { class: 'card craft-panel', id: 'craft-panel' }),
      ]),
    ]);
    renderCraftGrid(grid, count);
  }
  const panel = $('#craft-panel');
  if (!panel.dataset.fit) {
    panel.dataset.fit = '1';
    const fit = () => panel.style.setProperty('--panel-top', `${Math.min(90, innerHeight - panel.offsetHeight - 16)}px`);
    new ResizeObserver(fit).observe(panel);
    addEventListener('resize', fit);
  }
  if (sel && MP.items[sel]) {
    fill(panel, itemDetail(sel));
    document.querySelectorAll('#crafting .mc-slot.selected').forEach((n) => n.classList.remove('selected'));
    if (innerWidth < 900) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else {
    fill(panel, el('div', { class: 'craft-hint' }, [
      el('span', { class: 'mc-slot big' }, MP.icon('minecraft:crafting_table')),
      el('p', {}, 'Wähle links ein Item aus, um sein Rezept in der Werkbank zu sehen.'),
      el('p', { class: 'muted small' }, 'Ein Klick auf eine Zutat zeigt deren Rezept. Wechselnde Zutaten stehen für „beliebig aus dieser Gruppe“ (Tag).'),
    ]));
  }
}
