// Sammelt Rezepte, Item-Tags, Namen, Modelle und Texturen aus Vanilla-Daten und Mod-Jars
// und baut daraus die kompakten Dateien für die Reiter „Crafting“ und „Wiki“.
const JSON5 = require('json5');

const parseJson = (buf) => {
  const text = buf.toString('utf8').replace(/^﻿/, '');
  try { return JSON.parse(text); } catch { try { return JSON5.parse(text); } catch { return null; } }
};
const withNs = (id, ns = 'minecraft') => (id.includes(':') ? id : `${ns}:${id}`);
const prettify = (id) => id.split(':').pop().split('/').pop().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

// Minimaler Leser für (neoforge.)mods.toml: nur die [[mods]]-Blöcke mit einfachen Schlüssel=Wert-Paaren
function parseModsToml(text) {
  const mods = [];
  let cur = null, section = '';
  const lines = text.replace(/\r/g, '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    const head = line.match(/^\[\[?\s*([^\]]+?)\s*\]\]?/);
    if (head) {
      section = head[1];
      if (line.startsWith('[[') && section === 'mods') { cur = {}; mods.push(cur); }
      continue;
    }
    if (section !== 'mods' || !cur) continue;
    const kv = line.match(/^([A-Za-z_][\w.-]*)\s*=\s*(.*)$/);
    if (!kv) continue;
    let [, key, value] = kv;
    if (value.startsWith("'''") || value.startsWith('"""')) {
      const q = value.slice(0, 3);
      let body = value.slice(3);
      while (!body.includes(q) && i + 1 < lines.length) body += '\n' + lines[++i];
      value = body.slice(0, body.indexOf(q));
    } else if (/^["']/.test(value)) {
      const q = value[0];
      const end = value.indexOf(q, 1);
      value = value.slice(1, end < 0 ? undefined : end).replace(/\\n/g, '\n');
    } else {
      value = value.replace(/\s+#.*$/, '');
    }
    cur[key] = value;
  }
  return mods;
}

const COLORS = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
const DYE = { white: '#f9fffe', orange: '#f9801d', magenta: '#c74ebd', light_blue: '#3ab3da', yellow: '#fed83d', lime: '#80c71f', pink: '#f38baa', gray: '#474f52', light_gray: '#9d9d97', cyan: '#169c9c', purple: '#8932b8', blue: '#3c44aa', brown: '#835432', green: '#5e7c16', red: '#b02e26', black: '#1d1d21' };
// Ausschnitte aus Mob-Texturen: [Textur, x, y, Breite, Höhe, Ziel-x, Ziel-y]
const chest = (t) => ({ w: 14, h: 15, parts: [[t, 14, 14, 14, 5, 0, 0], [t, 14, 33, 14, 10, 0, 5], [t, 1, 1, 2, 4, 6, 3]] });
const face = (t, w = 8) => ({ w, h: 8, parts: [[t, 8, 8, w, 8, 0, 0]] });
function vanillaSpecial(path) {
  let m;
  if (path === 'shield') return { crop: { w: 12, h: 22, parts: [[['minecraft:entity/shield/shield_base_nopattern', 'minecraft:entity/shield_base_nopattern'], 1, 1, 12, 22, 0, 0]] } };
  if ((m = path.match(/^(?:waxed_)?(exposed_|weathered_|oxidized_)?copper_chest$/))) return { crop: chest(`minecraft:entity/chest/copper${m[1] ? '_' + m[1].slice(0, -1) : ''}`) };
  if (path === 'chest') return { crop: chest('minecraft:entity/chest/normal') };
  if (path === 'trapped_chest') return { crop: chest('minecraft:entity/chest/trapped') };
  if (path === 'ender_chest') return { crop: chest('minecraft:entity/chest/ender') };
  if ((m = path.match(/^(\w+)_bed$/)) && DYE[m[1]]) {
    const t = `minecraft:entity/bed/${m[1]}`;
    return { crop: { w: 16, h: 32, parts: [[t, 6, 6, 16, 16, 0, 0], [t, 6, 28, 16, 16, 0, 16]] } };
  }
  if ((m = path.match(/^(\w+)_banner$/)) && DYE[m[1]]) return { crop: { w: 20, h: 40, tint: DYE[m[1]], parts: [[['minecraft:entity/banner/banner_base', 'minecraft:entity/banner_base'], 1, 1, 20, 40, 0, 0]] } };
  if (path === 'shulker_box') return { cube: ['minecraft:block/shulker_box', 'minecraft:block/shulker_box', 'minecraft:block/shulker_box'] };
  if ((m = path.match(/^(\w+)_shulker_box$/)) && DYE[m[1]]) { const t = `minecraft:block/${m[1]}_shulker_box`; return { cube: [t, t, t] }; }
  const heads = { skeleton_skull: 'skeleton/skeleton', wither_skeleton_skull: 'skeleton/wither_skeleton', zombie_head: 'zombie/zombie', creeper_head: 'creeper/creeper', player_head: 'player/wide/steve' };
  if (heads[path]) return { crop: face(`minecraft:entity/${heads[path]}`) };
  if (path === 'piglin_head') return { crop: face('minecraft:entity/piglin/piglin', 10) };
  if (path === 'dragon_head') return { crop: { w: 16, h: 16, parts: [['minecraft:entity/enderdragon/dragon', 128, 46, 16, 16, 0, 0]] } };
  if (path === 'decorated_pot') return { layers: ['minecraft:entity/decorated_pot/decorated_pot_side'] };
  if (path === 'conduit') return { layers: ['minecraft:block/conduit'] };
  // Eingefärbte Items: Lederrüstung und Tränke tragen im Spiel eine Farbe
  if (/^leather_(helmet|chestplate|leggings|boots|horse_armor)$/.test(path)) return { tint: { 0: '#a06540' } };
  if (/^(potion|splash_potion|lingering_potion)$/.test(path)) return { tint: { 0: '#385dc6' } };
  if (path === 'tipped_arrow') return { tint: { 0: '#385dc6' } };
  return null;
}

// PNG-Größe aus dem Dateikopf (für Texturausschnitte)
const pngSize = (buf) => (buf && buf.readUInt32BE(12) === 0x49484452 ? [buf.readUInt32BE(16), buf.readUInt32BE(20)] : [64, 64]);

class Collector {
  constructor() {
    this.recipes = new Map(); // id -> json (spätere Quellen überschreiben frühere, wie bei Datapacks)
    this.tagFiles = []; // [tagId, json] in Ladereihenfolge
    this.models = new Map(); // ns:item/x bzw. ns:block/x -> json
    this.itemDefs = new Map(); // ns:x -> Item-Definition aus assets/<ns>/items/ (seit Minecraft 1.21.4)
    this.lang = { de_de: {}, en_us: {} };
    this.textures = new Map(); // ns:pfad -> () => Buffer
    this.mods = new Map(); // modId -> Infos
    this.loadedMods = new Set(['minecraft', 'neoforge', 'c']);
  }

  // Eine Datei aus einem Archiv übernehmen. get() liefert den Inhalt erst bei Bedarf.
  ingest(name, get, source = {}) {
    let m;
    if ((m = name.match(/^data\/([^/]+)\/recipes?\/(.+)\.json$/))) {
      const json = parseJson(get());
      if (json) this.recipes.set(`${m[1]}:${m[2]}`, json);
    } else if ((m = name.match(/^data\/([^/]+)\/tags\/items?\/(.+)\.json$/))) {
      const json = parseJson(get());
      if (json) this.tagFiles.push([`${m[1]}:${m[2]}`, json]);
    } else if ((m = name.match(/^assets\/([^/]+)\/models\/(item|block)\/(.+)\.json$/))) {
      const json = parseJson(get());
      if (json) this.models.set(`${m[1]}:${m[2]}/${m[3]}`, json);
    } else if ((m = name.match(/^assets\/([^/]+)\/items\/(.+)\.json$/))) {
      const json = parseJson(get());
      if (json?.model) this.itemDefs.set(`${m[1]}:${m[2]}`, json.model);
    } else if ((m = name.match(/^assets\/([^/]+)\/lang\/(de_de|en_us)\.json$/))) {
      const json = parseJson(get());
      if (json) Object.assign(this.lang[m[2]], json);
    } else if ((m = name.match(/^assets\/([^/]+)\/textures\/(.+)\.png$/))) {
      this.textures.set(`${m[1]}:${m[2]}`, get);
    } else if (/^META-INF\/(neoforge\.)?mods\.toml$/.test(name)) {
      const text = get().toString('utf8');
      for (const mod of parseModsToml(text)) {
        if (!mod.modId || this.mods.has(mod.modId)) continue;
        const version = !mod.version || mod.version.includes('${') ? source.version || '' : mod.version;
        this.mods.set(mod.modId, {
          id: mod.modId,
          name: mod.displayName || prettify(mod.modId),
          version,
          authors: mod.authors || '',
          description: (mod.description || '').trim(),
          url: mod.displayURL || '',
          logoFile: mod.logoFile || '',
          file: source.file || '',
          getLogo: source.read && mod.logoFile ? () => source.read(mod.logoFile.replace(/^\//, '')) : null,
        });
        this.loadedMods.add(mod.modId);
      }
    }
  }

  // ---------- Bedingungen (z. B. „nur wenn Mod X geladen ist“) ----------
  condition(c) {
    if (!c || typeof c !== 'object') return true;
    const type = String(c.type || '').replace(/^(neo)?forge:/, '');
    switch (type) {
      case 'mod_loaded': return this.loadedMods.has(c.modid);
      case 'not': return !this.condition(c.value);
      case 'and': return (c.values || []).every((v) => this.condition(v));
      case 'or': return (c.values || []).some((v) => this.condition(v));
      case 'false': return false;
      case 'item_exists': return this.itemExists(withNs(c.item));
      case 'tag_empty': return !this.resolveTag(withNs(c.tag)).size;
      default: return true;
    }
  }
  conditionsOk(json) {
    const list = json['neoforge:conditions'] || json.conditions || json['forge:conditions'];
    return !Array.isArray(list) || list.every((c) => this.condition(c));
  }

  // ---------- Items ----------
  langName(id) {
    const [ns, path] = id.split(':');
    for (const l of [this.lang.de_de, this.lang.en_us]) {
      const v = l[`item.${ns}.${path}`] || l[`block.${ns}.${path}`];
      if (v) return v;
    }
    return null;
  }
  itemExists(id) {
    if (!this.knownItems) {
      this.knownItems = new Set();
      for (const key of this.models.keys()) if (key.includes(':item/')) this.knownItems.add(key.replace(':item/', ':'));
      for (const key of this.itemDefs.keys()) this.knownItems.add(key);
    }
    return this.knownItems.has(id);
  }

  // ---------- Tags ----------
  buildTags() {
    this.tags = new Map();
    for (const [id, json] of this.tagFiles) {
      const list = json.replace ? [] : this.tags.get(id) || [];
      for (const v of json.values || []) {
        const entry = typeof v === 'string' ? v : v?.id;
        if (entry) list.push(entry);
      }
      this.tags.set(id, list);
    }
    this.resolved = new Map();
  }
  resolveTag(id, seen = new Set()) {
    if (this.resolved.has(id)) return this.resolved.get(id);
    const out = new Set();
    if (seen.has(id)) return out;
    seen.add(id);
    for (const e of this.tags.get(id) || []) {
      if (e.startsWith('#')) for (const x of this.resolveTag(withNs(e.slice(1)), seen)) out.add(x);
      else { const item = withNs(e); if (this.itemExists(item)) out.add(item); }
    }
    this.resolved.set(id, out);
    return out;
  }

  // Kategorie je Item aus den Tags (Vanilla „minecraft:“ und gemeinsame Tags „c:“ der Mods).
  // Reihenfolge = Vorrang: ein Schwert ist eine Waffe, auch wenn es zusätzlich als Werkzeug getaggt ist.
  categories(itemIds) {
    const groups = [
      ['w', ['minecraft:swords', 'minecraft:spears', 'minecraft:arrows', 'c:tools/melee_weapon', 'c:tools/ranged_weapon', 'c:tools/bow', 'c:tools/crossbow', 'c:tools/spear', 'c:tools/trident', 'c:tools/mace', 'c:melee_weapon_tools', 'c:ranged_weapon_tools', 'c:bow_tools', 'c:crossbow_tools']],
      ['a', ['c:armors', 'minecraft:head_armor', 'minecraft:chest_armor', 'minecraft:leg_armor', 'minecraft:foot_armor', 'minecraft:trimmable_armor', 'c:armor']],
      ['t', ['c:tools', 'minecraft:pickaxes', 'minecraft:axes', 'minecraft:shovels', 'minecraft:hoes', 'c:tools/shear', 'c:tools/fishing_rod', 'c:tools/brush', 'c:tools/igniter', 'c:tools/wrench', 'c:wrenches', 'c:shears']],
      ['f', ['c:foods', 'c:food', 'minecraft:foods']],
      ['m', ['c:ingots', 'c:nuggets', 'c:gems', 'c:dusts', 'c:plates', 'c:gears', 'c:rods', 'c:raw_materials', 'c:wires', 'c:dyes', 'c:crops', 'c:seeds', 'c:slime_balls', 'c:leathers', 'c:strings', 'c:gunpowders', 'c:ender_pearls', 'c:bones', 'c:feathers', 'c:silicon']],
    ];
    const cat = new Map();
    // Vanilla-Items ohne passenden Tag
    const fixed = { w: ['bow', 'crossbow', 'trident', 'mace', 'tipped_arrow'], t: ['shears', 'fishing_rod', 'flint_and_steel', 'brush', 'carrot_on_a_stick', 'warped_fungus_on_a_stick', 'compass', 'recovery_compass', 'clock', 'spyglass', 'lead'], a: ['shield', 'elytra', 'turtle_helmet', 'wolf_armor'] };
    for (const [code, ids] of Object.entries(fixed)) for (const p of ids) cat.set(`minecraft:${p}`, code);
    const tagIds = [...this.tags.keys()];
    for (const [code, roots] of groups) {
      for (const root of roots) {
        for (const tag of tagIds.filter((t) => t === root || t.startsWith(root + '/'))) {
          for (const item of this.resolveTag(tag)) if (!cat.has(item)) cat.set(item, code);
        }
      }
    }
    // Rest: Blöcke (haben einen Block-Namen oder ein Blockmodell), sonst „Sonstiges“
    for (const id of itemIds) {
      if (cat.has(id)) continue;
      const [ns, path] = id.split(':');
      const block = this.lang.en_us[`block.${ns}.${path}`] || this.lang.de_de[`block.${ns}.${path}`] || this.models.has(`${ns}:block/${path}`);
      cat.set(id, block ? 'b' : 'i');
    }
    return cat;
  }

  // Zutat -> { items: [...], tag? } – deckt Vanilla und die üblichen NeoForge-Zutattypen ab
  ingredient(x) {
    if (!x) return null;
    if (Array.isArray(x)) {
      const parts = x.map((y) => this.ingredient(y)).filter(Boolean);
      if (!parts.length) return null;
      return { items: [...new Set(parts.flatMap((p) => p.items))], tag: parts.length === 1 ? parts[0].tag : undefined };
    }
    if (typeof x === 'string') return x.startsWith('#') ? this.ingredient({ tag: x.slice(1) }) : this.ingredient({ item: x });
    if (x.item) { const id = withNs(x.item); return { items: [id] }; }
    if (x.tag) { const tag = withNs(x.tag); const items = [...this.resolveTag(tag)]; return items.length ? { items, tag } : null; }
    // Zusammengesetzte Zutaten (neoforge:compound, components, difference …): enthaltene Items einsammeln
    for (const key of ['children', 'ingredients', 'items', 'base', 'ingredient', 'value', 'values']) {
      if (x[key]) return this.ingredient(x[key]);
    }
    return null;
  }

  result(r) {
    if (!r) return null;
    if (typeof r === 'string') return [withNs(r), 1];
    const id = r.id || r.item;
    if (typeof id !== 'string') return null;
    return [withNs(id), Number(r.count) || 1];
  }

  // ---------- Modelle & Symbole ----------
  model(ref, kind) {
    let id = String(ref);
    if (!id.includes(':')) id = `minecraft:${id}`;
    const [ns, path] = id.split(':');
    if (!path.startsWith('item/') && !path.startsWith('block/')) return this.models.get(`${ns}:${kind}/${path}`) ? { key: `${ns}:${kind}/${path}` } : null;
    return this.models.has(`${ns}:${path}`) ? { key: `${ns}:${path}` } : { key: `${ns}:${path}`, missing: true };
  }
  // Modell samt Eltern auflösen: Texturen zusammenführen, Elternkette merken
  flatten(key) {
    const chain = [];
    const textures = {};
    let cur = key;
    for (let i = 0; i < 12 && cur; i++) {
      chain.push(cur);
      const json = this.models.get(cur);
      if (!json) break;
      for (const [k, v] of Object.entries(json.textures || {})) if (!(k in textures)) textures[k] = v;
      if (!json.parent) break;
      let parent = String(json.parent);
      if (!parent.includes(':')) parent = `minecraft:${parent}`;
      cur = parent;
    }
    const resolve = (v, depth = 0) => {
      if (typeof v !== 'string') return null;
      if (v.startsWith('#')) return depth > 8 ? null : resolve(textures[v.slice(1)], depth + 1);
      return withNs(v);
    };
    return { chain, tex: (k) => resolve(textures[k]), keys: Object.keys(textures) };
  }
  icon(id) {
    const [ns, path] = id.split(':');
    const has = (t) => t && this.textures.has(t);
    const special = ns === 'minecraft' ? vanillaSpecial(path) : null;
    if (special?.crop) {
      const parts = special.crop.parts.map(([t, ...rest]) => [[].concat(t).find(has), ...rest]);
      if (parts.every(([t]) => t)) {
        const size = {};
        for (const [t] of parts) size[t] = size[t] || pngSize(this.textures.get(t)());
        return { crop: { ...special.crop, parts: parts.map((p) => [...p, ...size[p[0]]]) } };
      }
    }
    if (special?.cube && special.cube.every(has)) return { cube: special.cube };
    if (special?.layers && special.layers.every(has)) return { layers: special.layers };
    const base = this.iconPlain(id);
    if (special?.tint && base?.layers) base.tints = special.tint;
    return base;
  }
  // Aus einer Item-Definition (assets/<ns>/items/) das Modell fürs Inventar wählen:
  // bei Auswahl/Bedingungen den Standardfall, bei zusammengesetzten Modellen das erste
  pickModel(def, depth = 0) {
    if (!def || typeof def !== 'object' || depth > 8) return null;
    const type = String(def.type || '').replace(/^minecraft:/, '');
    if (type === 'model' && def.model) return { model: withNs(String(def.model)), tints: def.tints || [] };
    if (type === 'special') return { model: def.base ? withNs(String(def.base)) : null, special: true, tints: [] };
    if (type === 'composite') return this.pickModel((def.models || [])[0], depth + 1);
    if (type === 'condition') return this.pickModel(def.on_false, depth + 1) || this.pickModel(def.on_true, depth + 1);
    if (type === 'select' || type === 'range_dispatch') {
      return this.pickModel(def.fallback, depth + 1) || this.pickModel((def.cases || def.entries || [])[0]?.model, depth + 1);
    }
    return this.pickModel(def.model, depth + 1);
  }
  // Farbe eines Tint-Eintrags (z. B. Laub, Lederrüstung, Tränke) als #rrggbb
  tintColor(t) {
    if (!t || typeof t !== 'object') return null;
    const type = String(t.type || '').replace(/^minecraft:/, '');
    const v = t.value ?? t.default;
    if (typeof v === 'number') return `#${((v >>> 0) & 0xffffff).toString(16).padStart(6, '0')}`;
    if (Array.isArray(v)) return `#${v.slice(0, 3).map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('')}`;
    if (type === 'grass') return '#7cbd6b';
    if (type === 'foliage') return '#59ae30';
    return null;
  }
  iconPlain(id) {
    const [ns, path] = id.split(':');
    const def = this.pickModel(this.itemDefs.get(id));
    const m = this.flatten(def?.model || `${ns}:item/${path}`);
    const tints = (def?.tints || []).map((t) => this.tintColor(t));
    const withTint = (r) => {
      if (!r || !tints.some(Boolean)) return r;
      if (r.layers) r.tints = Object.fromEntries(tints.map((t, i) => [i, t]).filter(([, t]) => t));
      if (r.cube && tints[0]) r.cubeTint = tints[0];
      return r;
    };
    return withTint(this.iconModel(id, m, def));
  }
  iconModel(id, m, def) {
    const [ns, path] = id.split(':');
    if (def?.special && !def.model) {
      const guess = [`${ns}:item/${path}`, `${ns}:block/${path}`].find((t) => this.textures.has(t));
      return guess ? { layers: [guess] } : null;
    }
    const has = (t) => t && this.textures.has(t);
    // Im Spiel als Modell gezeichnet (Truhen, Dreizack …): gleichnamige Item-Textur bevorzugen
    if (m.chain.some((c) => c.includes('builtin/entity')) && has(`${ns}:item/${path}`)) return { layers: [`${ns}:item/${path}`] };
    const isGenerated = m.chain.some((c) => /^minecraft:(item\/generated|item\/handheld|builtin\/generated)/.test(c));
    if (isGenerated || m.tex('layer0')) {
      const layers = ['layer0', 'layer1', 'layer2'].map((k) => m.tex(k)).filter(has);
      if (layers.length) return { layers };
    }
    const cube = m.chain.some((c) => /^minecraft:block\/(cube|cube_all|cube_column|cube_bottom_top|orientable|orientable_with_bottom|stairs|slab)$/.test(c));
    const pick = (...keys) => keys.map((k) => m.tex(k)).find(has);
    if (cube) {
      const top = pick('up', 'top', 'end', 'all', 'texture', 'side', 'particle');
      const left = pick('south', 'front', 'north', 'side', 'all', 'texture', 'particle');
      const right = pick('east', 'side', 'west', 'all', 'texture', 'particle');
      if (top && left && right) return { cube: [top, left, right] };
    }
    const flat = pick('layer0', 'cross', 'plant', 'texture', 'all', 'side', 'front', 'particle') || m.keys.map((k) => m.tex(k)).find(has);
    if (flat) return { layers: [flat] };
    // Fallback: gleichnamige Item- oder Blocktextur, bei Eimern mit Flüssigkeit (vom Mod eingefärbt) der leere Eimer
    const guess = [`${ns}:item/${path}`, `${ns}:block/${path}`, /_bucket$/.test(path) ? 'minecraft:item/bucket' : null].find(has);
    return guess ? { layers: [guess] } : null;
  }

  // Spezialrezepte von Minecraft (im Spiel fest einprogrammiert, nicht als Rezeptdatei) als Werkbank-Rezepte
  addSpecialRecipes() {
    const types = new Set([...this.recipes.values()].map((j) => j?.type));
    const add = (id, json) => { if (!this.recipes.has(id)) this.recipes.set(id, json); };
    const dyes = COLORS.map((c) => ({ item: `minecraft:${c}_dye` }));
    if (types.has('minecraft:crafting_special_firework_rocket')) add('minecraft:firework_rocket (spezial)', { type: 'minecraft:crafting_shapeless', ingredients: [{ item: 'minecraft:paper' }, { item: 'minecraft:gunpowder' }], result: { id: 'minecraft:firework_rocket', count: 3 } });
    if (types.has('minecraft:crafting_special_firework_star')) add('minecraft:firework_star (spezial)', { type: 'minecraft:crafting_shapeless', ingredients: [{ item: 'minecraft:gunpowder' }, dyes], result: { id: 'minecraft:firework_star' } });
    if (types.has('minecraft:crafting_special_tippedarrow')) add('minecraft:tipped_arrow (spezial)', { type: 'minecraft:crafting_shaped', pattern: ['AAA', 'APA', 'AAA'], key: { A: { item: 'minecraft:arrow' }, P: { item: 'minecraft:lingering_potion' } }, result: { id: 'minecraft:tipped_arrow', count: 8 } });
    if (types.has('minecraft:crafting_decorated_pot')) add('minecraft:decorated_pot (spezial)', { type: 'minecraft:crafting_shaped', pattern: [' B ', 'B B', ' B '], key: { B: { tag: 'minecraft:decorated_pot_ingredients' } }, result: { id: 'minecraft:decorated_pot' } });
    if (types.has('minecraft:crafting_special_suspiciousstew')) add('minecraft:suspicious_stew (spezial)', { type: 'minecraft:crafting_shapeless', ingredients: [{ item: 'minecraft:red_mushroom' }, { item: 'minecraft:brown_mushroom' }, { item: 'minecraft:bowl' }, { tag: 'minecraft:small_flowers' }], result: { id: 'minecraft:suspicious_stew' } });
    if (types.has('minecraft:crafting_special_bookcloning')) add('minecraft:written_book (spezial)', { type: 'minecraft:crafting_shapeless', ingredients: [{ item: 'minecraft:written_book' }, { item: 'minecraft:writable_book' }], result: { id: 'minecraft:written_book', count: 2 } });
    if (types.has('minecraft:crafting_special_mapcloning')) add('minecraft:filled_map (spezial)', { type: 'minecraft:crafting_shapeless', ingredients: [{ item: 'minecraft:filled_map' }, { item: 'minecraft:map' }], result: { id: 'minecraft:filled_map', count: 2 } });
    if (types.has('minecraft:crafting_special_shulkerboxcoloring')) {
      for (const c of COLORS) add(`minecraft:${c}_shulker_box (spezial)`, { type: 'minecraft:crafting_shapeless', ingredients: [{ tag: 'minecraft:shulker_boxes' }, { item: `minecraft:${c}_dye` }], result: { id: `minecraft:${c}_shulker_box` } });
    }
  }

  // ---------- Alles zusammenbauen ----------
  build({ mc, loader }) {
    this.buildTags();
    const ings = [];
    const ingIndex = new Map();
    const addIng = (ing) => {
      if (!ing) return -1;
      const key = ing.tag ? `#${ing.tag}` : ing.items.join(',');
      if (!ingIndex.has(key)) { ingIndex.set(key, ings.length); ings.push(ing.tag ? { t: ing.tag, i: ing.items } : { i: ing.items }); }
      return ingIndex.get(key);
    };

    const crafting = [];
    const other = [];
    this.addSpecialRecipes();
    const skipped = { conditions: 0, unknown: 0, foreign: 0 };
    // Namensräume, die es im Spiel wirklich gibt: geladene Mods plus Namensräume mit eigenen Assets (z. B. per KubeJS angelegte Items)
    const assetNs = new Set([...this.itemDefs.keys(), ...this.models.keys()].map((k) => k.split(':')[0]));
    const knownNs = (ns) => this.loadedMods.has(ns) || assetNs.has(ns);
    // Rezepte für fehlende Mods (z. B. Create-Kompatibilität ohne Create) lädt das Spiel nicht: unbekannter Typ oder unbekanntes Item
    // Zutaten stehen seit 1.21.2 oft nur als Text ("mod:item"), Tags mit "#" sind auch für fehlende Mods erlaubt (dann leer)
    const ID = /^[a-z0-9_.-]+:[a-z0-9_/.-]+$/;
    const foreign = (v, depth = 0) => {
      if (depth > 8 || v == null) return false;
      if (typeof v === 'string') return ID.test(v) && !knownNs(v.split(':')[0]);
      if (typeof v !== 'object') return false;
      for (const [k, x] of Object.entries(v)) {
        if (k === 'type' || k === 'neoforge:conditions' || k === 'conditions' || k === 'group' || k === 'category') continue;
        if (foreign(x, depth + 1)) return true;
      }
      return false;
    };
    const isTable = (type, json) => {
      if (type === 'minecraft:crafting_shaped' || type === 'minecraft:crafting_shapeless') return true;
      const p = type.split(':')[1] || '';
      if (/mechanical|extended|table|avaritia|tier/.test(p)) return false;
      return /(^|_)shape(d|less)/.test(p) && (json.pattern || json.ingredients);
    };
    for (const [id, json] of this.recipes) {
      if (!json || typeof json !== 'object' || !json.type) continue;
      if (!this.conditionsOk(json)) { skipped.conditions++; continue; }
      const type = withNs(String(json.type));
      if (!knownNs(type.split(':')[0]) || foreign(json)) { skipped.foreign++; continue; }
      const out = this.result(json.result);
      if (isTable(type, json) && out) {
        if (json.pattern && json.key) {
          const pattern = json.pattern.map(String);
          const h = pattern.length, w = Math.max(...pattern.map((r) => r.length));
          if (h > 3 || w > 3) continue;
          const keyIdx = {};
          for (const [k, v] of Object.entries(json.key)) keyIdx[k] = addIng(this.ingredient(v));
          const grid = [];
          for (const row of pattern) for (let x = 0; x < w; x++) { const c = row[x] || ' '; grid.push(c === ' ' ? -1 : keyIdx[c] ?? -1); }
          if (grid.every((g) => g < 0)) continue;
          crafting.push([id, out[0], out[1], w, h, grid]);
          continue;
        }
        if (Array.isArray(json.ingredients) && json.ingredients.length <= 9) {
          const grid = json.ingredients.map((x) => addIng(this.ingredient(x))).filter((g) => g >= 0);
          if (grid.length) crafting.push([id, out[0], out[1], 0, 0, grid]);
          continue;
        }
      }
      // Alle übrigen Rezepte (Ofen, Maschinen …) in einfacher Form fürs Wiki
      const inputs = [];
      for (const key of ['ingredient', 'ingredients', 'input', 'inputs', 'base', 'addition', 'template', 'key']) {
        const v = json[key];
        if (!v) continue;
        const list = key === 'key' ? Object.values(v) : Array.isArray(v) ? v : [v];
        for (const x of list) { const i = addIng(this.ingredient(x?.ingredient || x)); if (i >= 0) inputs.push(i); }
      }
      const outs = [];
      for (const r of [json.result, ...(Array.isArray(json.results) ? json.results : []), json.output, ...(Array.isArray(json.outputs) ? json.outputs : [])]) {
        const o = this.result(r?.item && typeof r.item === 'object' ? r.item : r);
        if (o && this.itemExists(o[0])) outs.push(o);
      }
      if (outs.length && inputs.length) other.push([id, type, [...new Set(inputs)], outs]);
      else skipped.unknown++;
    }

    // Items: alles mit Item-Modell oder Sprachname, das in Rezepten vorkommt oder einen Namen hat
    const itemIds = new Set();
    for (const key of this.models.keys()) if (key.includes(':item/') && !key.includes('/template_')) itemIds.add(key.replace(':item/', ':'));
    for (const key of this.itemDefs.keys()) itemIds.add(key);
    const defNs = new Set([...this.itemDefs.keys()].map((k) => k.split(':')[0]));
    // Items, die nur einen Sprachnamen haben (Modell wird von der Mod erst im Spiel erzeugt)
    for (const l of [this.lang.de_de, this.lang.en_us]) {
      for (const key of Object.keys(l)) {
        const m = key.match(/^item\.([a-z0-9_.-]+)\.([a-z0-9_/]+)$/);
        // Nur für Mods ohne Item-Definitionen: sonst sind das Texte (z. B. „…_bee_name“), keine Items
        if (m && this.loadedMods.has(m[1]) && m[1] !== 'minecraft' && !defNs.has(m[1])) itemIds.add(`${m[1]}:${m[2]}`);
      }
    }
    const referenced = new Set(crafting.map((r) => r[1]));
    // Nur Zutaten von übernommenen Rezepten – verworfene Rezepte (z. B. Bienen für fehlende Mods) bringen sonst Schein-Items mit
    const usedIngs = new Set([...crafting.flatMap((r) => r[5]), ...other.flatMap((r) => r[2])]);
    const liveIngs = ings.filter((_, i) => usedIngs.has(i));
    for (const ing of liveIngs) for (const i of ing.i) referenced.add(i);
    for (const r of other) for (const [o] of r[3]) referenced.add(o);
    for (const r of crafting) itemIds.add(r[1]);
    for (const ing of liveIngs) for (const i of ing.i) itemIds.add(i);

    const texList = [];
    const texIdx = new Map();
    const tex = (t) => { if (!texIdx.has(t)) { texIdx.set(t, texList.length); texList.push(t); } return texIdx.get(t); };
    const items = {};
    itemIds.delete('minecraft:air');
    const cats = this.categories(itemIds);
    for (const id of [...itemIds].sort()) {
      const name = this.langName(id);
      const ic = this.icon(id);
      // Unbenannte Items sind meist Hilfsmodelle (z. B. Bogen beim Spannen) – nur behalten, wenn ein Rezept sie nutzt
      if (!name && !referenced.has(id)) continue;
      let icon = null;
      if (ic?.cube) icon = { c: ic.cube.map(tex), ...(ic.cubeTint ? { k: ic.cubeTint } : {}) };
      else if (ic?.crop) icon = { p: ic.crop.parts.map(([t, ...rest]) => [tex(t), ...rest]), w: ic.crop.w, h: ic.crop.h, ...(ic.crop.tint ? { t: ic.crop.tint } : {}) };
      else if (ic?.layers) icon = ic.layers.map((t, i) => (ic.tints?.[i] ? [tex(t), ic.tints[i]] : tex(t)));
      items[id] = [name || prettify(id), id.split(':')[0], icon, cats.get(id) || 'i'];
    }

    const mods = [...this.mods.values()].map(({ getLogo, ...m }) => m).sort((a, b) => a.name.localeCompare(b.name));
    const namespaces = {};
    for (const id of Object.keys(items)) { const ns = id.split(':')[0]; namespaces[ns] = (namespaces[ns] || 0) + 1; }
    for (const m of mods) m.items = namespaces[m.id] || 0;
    if (!this.mods.has('minecraft')) mods.unshift({ id: 'minecraft', name: 'Minecraft', version: mc, authors: 'Mojang Studios', description: 'Das Grundspiel.', url: 'https://www.minecraft.net', items: namespaces.minecraft || 0 });

    return {
      meta: { generatedAt: Date.now(), mc, loader, mods, counts: { items: Object.keys(items).length, crafting: crafting.length, other: other.length, recipes: this.recipes.size, tags: this.tags.size }, skipped },
      items: { tex: texList, items },
      crafting: { ings, recipes: crafting },
      other: { recipes: other },
      texList,
    };
  }
}

module.exports = { Collector, parseModsToml, prettify };
