// Liest die Vanilla-Statistikdateien (world/stats/<uuid>.json) und Fortschritte
// (world/advancements/<uuid>.json) und bereitet sie für das Dashboard auf.
const fs = require('fs');
const path = require('path');
const { summarizeModpack } = require('./modpack');

// Alle Fortbewegungsarten, die Minecraft in Zentimetern zählt
const DISTANCE_KEYS = {
  walk_one_cm: 'Gelaufen',
  sprint_one_cm: 'Gesprintet',
  crouch_one_cm: 'Geschlichen',
  swim_one_cm: 'Geschwommen',
  walk_on_water_one_cm: 'Auf Wasser',
  walk_under_water_one_cm: 'Unter Wasser',
  climb_one_cm: 'Geklettert',
  fall_one_cm: 'Gefallen',
  fly_one_cm: 'Geflogen',
  aviate_one_cm: 'Elytra',
  boat_one_cm: 'Boot',
  minecart_one_cm: 'Lore',
  horse_one_cm: 'Pferd',
  pig_one_cm: 'Schwein',
  strider_one_cm: 'Schreiter',
  happy_ghast_one_cm: 'Glücklicher Ghast',
};

// Minecraft hat keine "platziert"-Statistik. "minecraft:used" zählt aber jedes
// Benutzen eines Items – bei Blöcken ist das das Platzieren. Wir filtern daher
// alles heraus, was kein Block ist.
const NON_BLOCK = new RegExp([
  '_sword$', '_pickaxe$', '_axe$', '_shovel$', '_hoe$', '^bow$', '^crossbow$', '^trident$', '^mace$',
  '^shield$', 'bucket$', '_helmet$', '_chestplate$', '_leggings$', '_boots$', '^elytra$',
  '^flint_and_steel$', '^shears$', '^fishing_rod$', '^ender_pearl$', '^ender_eye$', '^snowball$',
  '^egg$', 'potion$', '^glass_bottle$', '^experience_bottle$', '^firework_rocket$', '^totem_of_undying$',
  '^spyglass$', '^compass$', '^recovery_compass$', '^clock$', 'map$', 'book$', '^bone_meal$',
  '^bread$', 'apple$', 'beef$', 'porkchop$', 'chicken$', 'mutton$', 'rabbit$', 'cod$', 'salmon$',
  'stew$', 'soup$', '^cookie$', '^melon_slice$', 'berries$', '^pumpkin_pie$', 'potato$', '^carrot$',
  '^golden_carrot$', '^beetroot$', '^dried_kelp$', '^honey_bottle$', '^cake$', '^tropical_fish$',
  '^pufferfish$', '^chorus_fruit$', '^spider_eye$', '^rotten_flesh$', '_spawn_egg$', '^lead$',
  '^name_tag$', '^saddle$', '_boat$', '_raft$', 'minecart$', '_on_a_stick$', '^brush$', '^wind_charge$',
  '^goat_horn$', '^music_disc', 'arrow$', '^fire_charge$', '_dye$', '^ink_sac$', '^glow_ink_sac$',
  '^bundle$', '_bundle$', '^wolf_armor$', '_horse_armor$', '^armor_stand$', '_banner_pattern$',
].join('|'));

const BOSSES = ['ender_dragon', 'wither', 'warden', 'elder_guardian'];

// Alle Kennzahlen, die das Dashboard kennt. `calc` bekommt den aufbereiteten
// Spieler (s. extract), `agg` sagt, wie die Gesamtstatistik gebildet wird.
const METRICS = [
  // Allgemein
  { key: 'playTicks', group: 'Allgemein', label: 'Spielzeit', format: 'time', icon: 'item/clock_00', calc: (p) => p.c('play_time') || p.c('play_one_minute') },
  { key: 'sessions', group: 'Allgemein', label: 'Logins', format: 'num', icon: 'item/oak_door', calc: (p) => p.c('leave_game') },
  { key: 'advancements', group: 'Allgemein', label: 'Fortschritte', format: 'num', icon: 'item/knowledge_book', calc: (p) => p.advancementList.length },
  { key: 'quests', group: 'Allgemein', label: 'Quests abgeschlossen', format: 'num', icon: 'item/writable_book', calc: (p) => p.quests },
  { key: 'sleeps', group: 'Allgemein', label: 'Nächte geschlafen', format: 'num', icon: 'item/phantom_membrane', calc: (p) => p.c('sleep_in_bed') },
  { key: 'sinceDeath', group: 'Allgemein', label: 'Überlebt seit Tod', format: 'time', icon: 'item/totem_of_undying', agg: 'max', calc: (p) => p.c('time_since_death') },

  // Bewegung
  { key: 'distanceCm', group: 'Bewegung', label: 'Strecke gesamt', format: 'dist', icon: 'item/compass_00', calc: (p) => p.distanceCm },
  { key: 'footCm', group: 'Bewegung', label: 'Zu Fuß', format: 'dist', icon: 'item/leather_boots', calc: (p) => p.c('walk_one_cm') + p.c('sprint_one_cm') + p.c('crouch_one_cm') },
  { key: 'elytraCm', group: 'Bewegung', label: 'Elytra-Flug', format: 'dist', icon: 'item/elytra', calc: (p) => p.c('aviate_one_cm') },
  { key: 'waterCm', group: 'Bewegung', label: 'Geschwommen', format: 'dist', icon: 'item/water_bucket', calc: (p) => p.c('swim_one_cm') + p.c('walk_under_water_one_cm') + p.c('walk_on_water_one_cm') },
  { key: 'rideCm', group: 'Bewegung', label: 'Geritten & gefahren', format: 'dist', icon: 'item/saddle',
    calc: (p) => ['boat', 'minecart', 'horse', 'pig', 'strider', 'happy_ghast'].reduce((a, k) => a + p.c(k + '_one_cm'), 0) },
  { key: 'fallCm', group: 'Bewegung', label: 'Gefallen', format: 'dist', icon: 'item/feather', calc: (p) => p.c('fall_one_cm') },
  { key: 'jumps', group: 'Bewegung', label: 'Sprünge', format: 'num', icon: 'item/rabbit_foot', calc: (p) => p.c('jump') },

  // Bergbau & Bauen
  { key: 'minedTotal', group: 'Bergbau & Bauen', label: 'Blöcke abgebaut', format: 'num', icon: 'item/diamond_pickaxe', calc: (p) => sum(p.mined) },
  { key: 'placedTotal', group: 'Bergbau & Bauen', label: 'Blöcke platziert', format: 'num', icon: 'block/bricks', calc: (p) => sum(p.placed) },
  { key: 'ores', group: 'Bergbau & Bauen', label: 'Erze abgebaut', format: 'num', icon: 'block/iron_ore', calc: (p) => sumWhere(p.mined, /_ore$|^ancient_debris$/) },
  { key: 'diamonds', group: 'Bergbau & Bauen', label: 'Diamanterze', format: 'num', icon: 'item/diamond', calc: (p) => sumWhere(p.mined, /diamond_ore$/) },
  { key: 'debris', group: 'Bergbau & Bauen', label: 'Antiker Schrott', format: 'num', icon: 'block/ancient_debris_side', calc: (p) => p.mined.ancient_debris || 0 },
  { key: 'logs', group: 'Bergbau & Bauen', label: 'Holz gefällt', format: 'num', icon: 'block/oak_log', calc: (p) => sumWhere(p.mined, /_log$|_stem$|_wood$|_hyphae$/) },
  { key: 'crafted', group: 'Bergbau & Bauen', label: 'Items gecraftet', format: 'num', icon: 'block/crafting_table_front', calc: (p) => sum(p.crafted) },
  { key: 'enchants', group: 'Bergbau & Bauen', label: 'Verzauberungen', format: 'num', icon: 'item/enchanted_book', calc: (p) => p.c('enchant_item') },
  { key: 'toolsBroken', group: 'Bergbau & Bauen', label: 'Werkzeuge verschlissen', format: 'num', icon: 'item/wooden_pickaxe', calc: (p) => sum(p.broken) },

  // Kampf
  { key: 'mobKills', group: 'Kampf', label: 'Mobs besiegt', format: 'num', icon: 'item/iron_sword', calc: (p) => p.c('mob_kills') },
  { key: 'playerKills', group: 'Kampf', label: 'PvP-Kills', format: 'num', icon: 'item/golden_sword', calc: (p) => p.c('player_kills') },
  { key: 'bossKills', group: 'Kampf', label: 'Bosse besiegt', format: 'num', icon: 'item/nether_star', calc: (p) => BOSSES.reduce((a, b) => a + (p.killed[b] || 0), 0) },
  { key: 'deaths', group: 'Kampf', label: 'Tode', format: 'num', icon: 'item/bone', calc: (p) => p.c('deaths') },
  { key: 'kd', group: 'Kampf', label: 'K/D-Verhältnis', format: 'ratio', icon: 'item/bow', agg: 'kd',
    calc: (p) => (p.c('mob_kills') + p.c('player_kills')) / Math.max(p.c('deaths'), 1) },
  { key: 'damageDealt', group: 'Kampf', label: 'Schaden ausgeteilt', format: 'hearts', icon: 'item/netherite_sword', calc: (p) => p.c('damage_dealt') },
  { key: 'damageTaken', group: 'Kampf', label: 'Schaden erlitten', format: 'hearts', icon: 'item/golden_apple', calc: (p) => p.c('damage_taken') },

  // Leben & Welt
  { key: 'fishCaught', group: 'Leben & Welt', label: 'Fische geangelt', format: 'num', icon: 'item/cod', calc: (p) => p.c('fish_caught') },
  { key: 'animalsBred', group: 'Leben & Welt', label: 'Tiere gezüchtet', format: 'num', icon: 'item/wheat', calc: (p) => p.c('animals_bred') },
  { key: 'trades', group: 'Leben & Welt', label: 'Handel mit Dorfbewohnern', format: 'num', icon: 'item/emerald', calc: (p) => p.c('traded_with_villager') },
  { key: 'chests', group: 'Leben & Welt', label: 'Kisten geöffnet', format: 'num', icon: 'block/barrel_side',
    calc: (p) => p.c('open_chest') + p.c('open_barrel') + p.c('open_shulker_box') + p.c('open_enderchest') },
  { key: 'pickedUp', group: 'Leben & Welt', label: 'Items aufgesammelt', format: 'num', icon: 'item/bundle', calc: (p) => sum(p.pickedUp) },
  { key: 'cake', group: 'Leben & Welt', label: 'Kuchenstücke gegessen', format: 'num', icon: 'item/cake', calc: (p) => p.c('eat_cake_slice') },
  { key: 'raids', group: 'Leben & Welt', label: 'Überfälle abgewehrt', format: 'num', icon: 'item/crossbow_standby', calc: (p) => p.c('raid_win') },
];

const strip = (obj = {}) => {
  const out = {};
  for (const [k, v] of Object.entries(obj)) out[k.replace(/^minecraft:/, '')] = v;
  return out;
};
const sum = (obj = {}) => Object.values(obj).reduce((a, b) => a + b, 0);
const sumWhere = (obj, re) => Object.entries(obj).reduce((a, [k, v]) => (re.test(k) ? a + v : a), 0);
const top = (obj, n = 10) =>
  Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, n).map(([id, count]) => ({ id, count }));
const addInto = (target, obj) => {
  for (const [k, v] of Object.entries(obj)) target[k] = (target[k] || 0) + v;
};

// "2026-12-14 21:11:23 +0100" -> Millisekunden
function parseMcDate(text) {
  const m = typeof text === 'string' && text.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-]\d{2})(\d{2})$/);
  return m ? Date.parse(`${m[1]}T${m[2]}${m[3]}:${m[4]}`) : null;
}

// Erledigte Fortschritte mit Zeitpunkt (Rezepte zählt Minecraft auch als Fortschritt – die lassen wir weg)
function listAdvancements(adv = {}) {
  return Object.entries(adv)
    .filter(([k, v]) => k !== 'DataVersion' && !k.includes(':recipes/') && v && v.done)
    .map(([id, v]) => ({ id, t: Math.max(0, ...Object.values(v.criteria || {}).map(parseMcDate).filter(Boolean)) || null }));
}

function extract(raw, advancements) {
  const s = raw.stats || {};
  const custom = strip(s['minecraft:custom']);
  const p = {
    c: (k) => custom[k] || 0,
    mined: strip(s['minecraft:mined']),
    placed: Object.fromEntries(Object.entries(strip(s['minecraft:used'])).filter(([id]) => !NON_BLOCK.test(id))),
    crafted: strip(s['minecraft:crafted']),
    broken: strip(s['minecraft:broken']),
    pickedUp: strip(s['minecraft:picked_up']),
    killed: strip(s['minecraft:killed']),
    killedBy: strip(s['minecraft:killed_by']),
    advancementList: listAdvancements(advancements),
    distance: {},
    distanceCm: 0,
  };
  for (const k of Object.keys(DISTANCE_KEYS)) {
    if (p.c(k)) {
      p.distance[k] = p.c(k);
      p.distanceCm += p.c(k);
    }
  }
  return p;
}

function summarizePlayer(entry, team) {
  const p = extract(entry.raw, entry.advancements);
  p.quests = team ? team.questsDone : 0;
  const stats = {};
  for (const m of METRICS) stats[m.key] = m.calc(p);
  return {
    player: {
      uuid: entry.uuid,
      name: entry.name,
      lastSeen: entry.lastSeen,
      team: team ? { id: team.id, name: team.name, color: team.color, type: team.type, size: team.members.length } : null,
      stats,
      distance: p.distance,
      topMined: top(p.mined),
      topPlaced: top(p.placed),
      topCrafted: top(p.crafted, 6),
      topKilled: top(p.killed, 6),
      topKilledBy: top(p.killedBy, 6),
      // Vollständige Zähler für den Vergleich mit dem nächsten Abruf (Live-Feed: Tode, Bosse)
      snapshot: { killedBy: p.killedBy, bosses: Object.fromEntries(BOSSES.filter((b) => p.killed[b]).map((b) => [b, p.killed[b]])) },
    },
    p,
  };
}

function aggregate(summaries) {
  const stats = {};
  for (const m of METRICS) {
    const values = summaries.map((s) => s.player.stats[m.key]);
    if (m.agg === 'max') stats[m.key] = Math.max(0, ...values);
    else if (m.agg !== 'kd') stats[m.key] = values.reduce((a, b) => a + b, 0);
  }
  stats.kd = (stats.mobKills + stats.playerKills) / Math.max(stats.deaths, 1);

  const distance = {}, mined = {}, placed = {}, killed = {}, killedBy = {};
  for (const { p } of summaries) {
    addInto(distance, p.distance);
    addInto(mined, p.mined);
    addInto(placed, p.placed);
    addInto(killed, p.killed);
    addInto(killedBy, p.killedBy);
  }
  // Blöcke/Items nach Mod (Namespace vor dem Doppelpunkt) zusammenzählen
  const mods = {};
  const crafted = {};
  for (const { p } of summaries) addInto(crafted, p.crafted);
  for (const [kind, obj] of [['mined', mined], ['placed', placed], ['crafted', crafted]]) {
    for (const [id, v] of Object.entries(obj)) {
      const ns = id.includes(':') ? id.split(':')[0] : 'minecraft';
      mods[ns] ||= { mod: ns, mined: 0, placed: 0, crafted: 0 };
      mods[ns][kind] += v;
    }
  }

  return {
    players: summaries.length,
    stats,
    distance,
    byMod: Object.values(mods).sort((a, b) => (b.mined + b.placed + b.crafted) - (a.mined + a.placed + a.crafted)),
    uniqueBlocksMined: Object.keys(mined).length,
    uniqueMobsKilled: Object.keys(killed).length,
    topMined: top(mined, 12),
    topPlaced: top(placed, 12),
    topKilled: top(killed, 8),
    topKilledBy: top(killedBy, 8),
  };
}

const readJson = (file, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
};

// Spielernamen aus allen Dateien sammeln, die der Server dafür anlegt
function readNames(dir) {
  const names = {};
  for (const file of ['whitelist.json', 'ops.json', 'usercache.json']) {
    for (const e of readJson(path.join(dir, file), [])) if (e.uuid && e.name) names[e.uuid] = e.name;
  }
  return names;
}

// Erwartet die Struktur des Server-Ordners: <dir>/stats, <dir>/advancements, <dir>/usercache.json …
function loadFromDisk(dir) {
  const names = readNames(dir);
  const statsDir = path.join(dir, 'stats');
  return fs.readdirSync(statsDir).filter((f) => f.endsWith('.json')).map((file) => {
    const uuid = path.basename(file, '.json');
    return {
      uuid,
      name: names[uuid] || null,
      raw: readJson(path.join(statsDir, file), {}),
      advancements: readJson(path.join(dir, 'advancements', file), {}),
      lastSeen: fs.statSync(path.join(statsDir, file)).mtimeMs,
    };
  });
}

const prettify = (id) => String(id).split(':').pop().split('/').pop().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

// Übersetzt Block-, Item- und Mob-IDs mit der deutschen Minecraft-Sprachdatei; Mod-IDs werden lesbar gemacht
function makeNamer(lang = {}) {
  const lookup = (id, kinds) => {
    if (!id) return null;
    const [ns, name] = String(id).includes(':') ? String(id).split(':') : ['minecraft', String(id)];
    if (ns === 'minecraft') for (const kind of kinds) if (lang[`${kind}.minecraft.${name}`]) return lang[`${kind}.minecraft.${name}`];
    return prettify(id);
  };
  return {
    prettify,
    text: (key) => lang[key] || null,
    item: (id) => lookup(id, ['block', 'item', 'entity']),
    entity: (id) => lookup(id, ['entity', 'item']),
    advancement: (id) => {
      const [ns, pth] = id.split(':');
      const key = pth.replace(/\//g, '.');
      return lang[`advancements.${key}.title`] || lang[`advancements.${ns}.${key}.title`] || prettify(pth);
    },
    advancementDesc: (id) => {
      const [ns, pth] = id.split(':');
      const key = pth.replace(/\//g, '.');
      return lang[`advancements.${key}.description`] || lang[`advancements.${ns}.${key}.description`] || null;
    },
  };
}

// Neueste Ereignisse aller Spieler: Fortschritte und (bei Modpacks) Quests
function buildFeed(summaries, entries, mp, namer) {
  const events = [];
  entries.forEach((e) => {
    const list = listAdvancements(e.advancements);
    const firstLogin = Math.min(...list.map((a) => a.t).filter(Boolean));
    for (const a of list) {
      // Mods vergeben beim ersten Login automatisch Fortschritte ("root", Handbuch …) – im Feed nur Rauschen
      const autoGranted = !a.id.startsWith('minecraft:') && (a.id.endsWith('root') || a.t - firstLogin < 60000);
      if (a.t && !autoGranted) {
        const mod = a.id.startsWith('minecraft:') ? null : prettify(a.id.split(':')[0]);
        events.push({ t: a.t, kind: 'advancement', uuid: e.uuid, title: namer.advancement(a.id), icon: 'item/knowledge_book', desc: namer.advancementDesc(a.id), detail: mod && `Mod: ${mod}` });
      }
    }
  });
  if (mp) {
    const teams = new Map(mp.teams.map((t) => [t.id, t]));
    for (const ev of mp.events) {
      const team = teams.get(ev.teamId);
      const solo = team && team.members.length === 1 ? team.members[0] : null;
      events.push({ ...ev, uuid: solo, team: solo ? null : { name: team?.name, color: team?.color } });
    }
  }
  events.sort((a, b) => b.t - a.t);
  const recent = {};
  for (const s of summaries) recent[s.player.uuid] = events.filter((ev) => ev.uuid === s.player.uuid).slice(0, 25);
  return { feed: events.slice(0, 150), recent };
}

function build(entries, { modpack = null, lang = {} } = {}) {
  const namer = makeNamer(lang);
  const mp = modpack ? summarizeModpack(modpack) : null;
  const teamOf = (uuid) => mp && mp.teams.find((t) => t.id === mp.playerTeam[uuid]);
  const summaries = entries.map((e) => summarizePlayer(e, teamOf(e.uuid))).sort((a, b) => b.player.stats.playTicks - a.player.stats.playTicks);
  const { feed, recent } = buildFeed(summaries, entries, mp, namer);
  for (const s of summaries) s.player.recent = recent[s.player.uuid];
  const totals = aggregate(summaries);
  // Quests zählen pro Team – Mitglieder einer Party nicht doppelt zählen
  if (mp) totals.stats.quests = mp.questsDone;

  // Deutsche Namen für alle IDs, die das Dashboard anzeigt
  const names = { items: {}, entities: {} };
  const lists = [totals, ...summaries.map((s) => s.player)];
  for (const l of lists) for (const key of ['topMined', 'topPlaced', 'topCrafted']) for (const { id } of l[key] || []) names.items[id] = namer.item(id);
  for (const l of lists) for (const key of ['topKilled', 'topKilledBy']) for (const { id } of l[key] || []) names.entities[id] = namer.entity(id);

  return {
    generatedAt: Date.now(),
    metrics: METRICS.map(({ calc, ...m }) => m),
    distanceLabels: DISTANCE_KEYS,
    totals,
    feed,
    names,
    modpack: mp && { ...mp, events: mp.events.slice(0, 60), playerTeam: undefined },
    players: summaries.map((s) => s.player),
  };
}

module.exports = { loadFromDisk, build, makeNamer };
