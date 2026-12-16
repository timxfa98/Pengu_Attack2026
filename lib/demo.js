// Erzeugt Beispieldaten im echten Minecraft-Statistikformat, damit das
// Dashboard auch ohne laufenden Server ausprobiert werden kann.
const NAMES = ['Tim', 'Notch', 'jeb_', 'Dinnerbone', 'Grumm', 'xXCreeperXx', 'Steve', 'Alex', 'Pingu', 'Herobrine'];
const BLOCKS = ['stone', 'deepslate', 'dirt', 'grass_block', 'oak_log', 'birch_log', 'sand', 'gravel', 'netherrack',
  'coal_ore', 'iron_ore', 'deepslate_iron_ore', 'copper_ore', 'gold_ore', 'diamond_ore', 'deepslate_diamond_ore',
  'ancient_debris', 'cobblestone', 'andesite', 'granite', 'diorite', 'tuff', 'snow_block', 'ice'];
const PLACE = ['cobblestone', 'oak_planks', 'stone_bricks', 'glass', 'torch', 'dirt', 'spruce_planks',
  'oak_stairs', 'crafting_table', 'furnace', 'chest', 'white_wool', 'lantern', 'bricks', 'quartz_block', 'blue_ice'];
const CRAFT = ['oak_planks', 'stick', 'torch', 'crafting_table', 'iron_pickaxe', 'furnace', 'chest', 'bread'];
const MOBS = ['zombie', 'skeleton', 'creeper', 'spider', 'enderman', 'cow', 'pig', 'sheep', 'chicken', 'blaze'];

const ADVANCEMENTS = [
  'story/root', 'story/mine_stone', 'story/upgrade_tools', 'story/smelt_iron', 'story/obtain_armor', 'story/lava_bucket',
  'story/iron_tools', 'story/deflect_arrow', 'story/form_obsidian', 'story/mine_diamond', 'story/enter_the_nether',
  'story/shiny_gear', 'story/enchant_item', 'story/follow_ender_eye', 'story/enter_the_end', 'nether/root',
  'nether/find_fortress', 'nether/obtain_blaze_rod', 'nether/get_wither_skull', 'end/kill_dragon', 'adventure/root',
  'adventure/kill_a_mob', 'adventure/trade', 'adventure/sleep_in_bed', 'adventure/shoot_arrow', 'husbandry/root',
  'husbandry/breed_an_animal', 'husbandry/fishy_business', 'husbandry/plant_seed', 'husbandry/tame_an_animal',
].map((id) => 'minecraft:' + id);

// Datumsformat, in dem Minecraft Fortschritte speichert: "2026-12-14 21:11:23 +0000"
const mcDate = (d) => d.toISOString().replace('T', ' ').slice(0, 19) + ' +0000';

// Deterministischer Zufall, damit die Demo bei jedem Start gleich aussieht
let seed = 2026;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const int = (min, max) => Math.floor(min + rnd() * (max - min));
const mc = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => ['minecraft:' + k, v]));
const pick = (list, scale) => mc(Object.fromEntries(list.filter(() => rnd() > 0.2).map((b) => [b, int(1, scale)])));

// Seltene Erze deutlich seltener machen, damit die Zahlen realistisch wirken
const rarer = (mined) => Object.fromEntries(Object.entries(mined).map(([k, v]) =>
  [k, /diamond|debris|gold/.test(k) ? Math.ceil(v / 60) : /_ore$/.test(k) ? Math.ceil(v / 6) : v]));

function demoEntries() {
  seed = 2026;
  return NAMES.map((name, i) => {
    const f = 0.3 + rnd() * 1.4; // Aktivitätsfaktor pro Spieler
    const custom = mc({
      play_time: Math.floor(int(20, 60) * 72000 * f),
      time_since_death: int(1, 10) * 72000,
      walk_one_cm: Math.floor(int(5e5, 3e6) * f),
      sprint_one_cm: Math.floor(int(3e5, 2e6) * f),
      crouch_one_cm: int(1e4, 1e5),
      swim_one_cm: int(1e4, 3e5),
      walk_under_water_one_cm: int(1e3, 5e4),
      fall_one_cm: int(2e4, 1e5),
      climb_one_cm: int(5e3, 5e4),
      boat_one_cm: rnd() > 0.5 ? int(1e4, 5e5) : 0,
      aviate_one_cm: rnd() > 0.6 ? int(1e5, 4e6) : 0,
      horse_one_cm: rnd() > 0.7 ? int(1e4, 3e5) : 0,
      mob_kills: Math.floor(int(50, 600) * f),
      player_kills: int(0, 15),
      deaths: int(1, 40),
      damage_dealt: Math.floor(int(20000, 150000) * f),
      damage_taken: int(5000, 60000),
      jump: Math.floor(int(2000, 15000) * f),
      fish_caught: int(0, 80),
      animals_bred: int(0, 60),
      traded_with_villager: int(0, 120),
      leave_game: int(3, 30),
      sleep_in_bed: int(0, 25),
      enchant_item: int(0, 40),
      open_chest: int(50, 900),
      open_barrel: int(0, 100),
      eat_cake_slice: int(0, 14),
      raid_win: rnd() > 0.8 ? int(1, 3) : 0,
    });
    // Echte Fortschritts-IDs mit Zeitstempeln, verteilt über die letzten drei Tage
    const advancements = {};
    for (const id of ADVANCEMENTS.filter(() => rnd() < 0.3 + f * 0.35)) {
      const when = new Date(Date.now() - int(60000, 3 * 86400000));
      advancements[id] = { criteria: { done: mcDate(when) }, done: true };
    }
    return {
      uuid: `demo-${i}`,
      name,
      lastSeen: Date.now() - int(0, 3 * 86400000),
      advancements,
      raw: {
        stats: {
          'minecraft:custom': custom,
          'minecraft:mined': rarer(pick(BLOCKS, Math.floor(4000 * f))),
          'minecraft:used': { ...pick(PLACE, Math.floor(1500 * f)), 'minecraft:diamond_pickaxe': 3000 },
          'minecraft:crafted': pick(CRAFT, 400),
          'minecraft:broken': pick(['iron_pickaxe', 'stone_pickaxe', 'iron_sword'], 8),
          'minecraft:picked_up': pick(BLOCKS, 3000),
          'minecraft:killed': { ...pick(MOBS, 150), ...(rnd() > 0.75 ? mc({ ender_dragon: 1 }) : {}) },
          'minecraft:killed_by': pick(MOBS.slice(0, 5), 6),
        },
        DataVersion: 4440,
      },
    };
  });
}

// Beispiel-Modpack im Format von lib/modpack.js#readModpack
function demoModpack() {
  seed = 4242;
  const CHAPTERS = {
    'Getting Started': ['crafting_table', 'wooden_pickaxe', 'furnace', 'iron_ingot', 'bread', 'red_bed', 'chest', 'shield'],
    'Tools & Armor': ['iron_pickaxe', 'iron_chestplate', 'diamond', 'diamond_sword', 'enchanting_table', 'anvil', 'netherite_ingot'],
    'Farming': ['wheat', 'carrot', 'potato', 'pumpkin', 'melon_slice', 'sugar_cane', 'bone_meal', 'cake', 'honey_bottle'],
    'Create': ['create:andesite_alloy', 'create:cogwheel', 'create:mechanical_press', 'create:brass_ingot', 'create:water_wheel', 'create:mechanical_drill'],
    'Mekanism': ['mekanism:metallurgic_infuser', 'mekanism:steel_ingot', 'mekanism:basic_energy_cube', 'mekanism:digital_miner'],
    'The Nether': ['flint_and_steel', 'obsidian', 'blaze_rod', 'ender_pearl', 'ender_eye', 'wither_skeleton_skull'],
  };
  let id = 1000;
  const chapters = Object.entries(CHAPTERS).map(([title, items], order) => ({
    id: String(id++), title, order, icon: items[0].includes(':') ? items[0] : 'minecraft:' + items[0],
    quests: items.map((item) => ({ id: String(id++), title: null, icon: item.includes(':') ? item : 'minecraft:' + item })),
  }));
  // Quest-Titel wie im echten Modpack: meist der Name des geforderten Items
  for (const ch of chapters) for (const q of ch.quests) {
    const nice = q.icon.split(':')[1].replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    q.title = nice;
    q.subtitle = `Teil des Kapitels ${ch.title}`;
    q.desc = [`Stelle ${nice} her oder finde es in der Welt.`, 'Damit schaltest du die nächsten Quests in diesem Kapitel frei.'];
    q.tasks = [`${nice} beschaffen`];
    q.rewards = ['16× Brot', '100 Erfahrungspunkte'];
  }

  const complete = (skill) => {
    const done = {};
    for (const ch of chapters) {
      const n = Math.floor(ch.quests.length * Math.min(1, skill * (0.4 + rnd())));
      ch.quests.slice(0, n).forEach((q) => { done[q.id] = Date.now() - int(60000, 3 * 86400000); });
      if (n === ch.quests.length) done[ch.id] = Date.now() - int(60000, 86400000);
    }
    return done;
  };
  const colors = ['#59DDFF', '#FF6B6B', '#FFD93D', '#6BCB77', '#B388FF', '#FF9F45', '#4D96FF'];
  const teams = [{
    id: 'party-1', type: 'party', name: 'Pinguin-Gang', color: '#7cc94f', members: ['demo-0', 'demo-8', 'demo-3'],
    completed: complete(0.9), claimed: int(40, 120), forceLoaded: int(2, 9), maxClaims: 500,
  }];
  for (let i = 0; i < NAMES.length; i++) {
    teams.push({
      id: `demo-${i}`, type: 'player', name: NAMES[i], color: colors[i % colors.length], members: [`demo-${i}`],
      completed: complete(0.2 + rnd() * 0.6), claimed: int(0, 60), forceLoaded: int(0, 4), maxClaims: 500,
    });
  }
  return { name: 'FTB Evolution 2 (Demo)', chapters, teams };
}

// Ein künstlicher "letzter Stand" vor drei Tagen, damit der Live-Feed in der Demo Tode, Bosse usw. zeigt
function demoPrevious(data) {
  const prev = JSON.parse(JSON.stringify(data));
  prev.generatedAt = Date.now() - 3 * 86400000;
  prev.history = [];
  prev.players = prev.players.filter((p, i) => i !== prev.players.length - 1); // jüngster Spieler ist neu
  prev.players.forEach((p, i) => {
    const s = p.stats;
    const killers = Object.keys(p.snapshot.killedBy);
    if (i % 2 === 0 && s.deaths && killers.length) {
      s.deaths -= 1;
      p.snapshot.killedBy[killers[i % killers.length]] -= 1;
    }
    if (i === 1 && p.snapshot.bosses.ender_dragon) delete p.snapshot.bosses.ender_dragon;
    if (i === 2) p.snapshot.bosses = { ...p.snapshot.bosses };
    if (i % 3 === 0 && s.diamonds > 3) s.diamonds -= 3;
    if (i === 0) s.playTicks -= 30 * 72000;   // Meilenstein, Erfolg und Titel
    if (i === 4) s.distanceCm = Math.min(s.distanceCm, 99000000);
  });
  if (!prev.players.some((p) => p.snapshot.bosses.ender_dragon !== undefined) && prev.players[1]) prev.players[1].snapshot.bosses = {};
  // Meilensteine: fast alle schon vor zehn Tagen erreicht, die jeweils höchsten bei Spielzeit und Abbau sind neu
  const { MILESTONES, milestoneId } = require('../public/shared');
  prev.milestones = {};
  for (const m of MILESTONES) {
    const done = m.goals.filter(([goal]) => (data.totals.stats[m.key] || 0) >= goal);
    const fresh = ['playTicks', 'minedTotal'].includes(m.key) ? done.slice(-1).map(([g]) => g) : [];
    const top = [...data.players].sort((a, b) => (b.stats[m.key] || 0) - (a.stats[m.key] || 0))[1] || data.players[0];
    for (const [goal] of done) {
      if (fresh.includes(goal)) continue;
      prev.milestones[milestoneId(m.key, goal)] = { t: Date.now() - (10 + done.length) * 86400000, mvp: { uuid: top.uuid, name: top.name, value: top.stats[m.key], share: 0.3 } };
    }
  }
  prev.timeline = demoTimeline(data);
  return prev;
}

// Beispiel-Verlauf über 21 Tage (alle 2 Stunden), der genau beim aktuellen Stand endet.
// Nur für die Demo – echte Daten entstehen erst mit jedem Abruf.
function demoTimeline(data) {
  const { TIMELINE_KEYS } = require('./history');
  seed = 99;
  const days = 21, step = 2 * 3600000, end = Date.now() - step;
  const n = Math.floor((days * 86400000) / step);
  // Aktivität je Spieler und Zeitschritt: abends mehr, manche Tage gar nicht
  const weights = data.players.map(() => {
    const off = Array.from({ length: days }, () => rnd() < 0.3);
    return Array.from({ length: n }, (_, i) => {
      const t = end - (n - 1 - i) * step;
      const hour = new Date(t).getHours();
      const day = Math.floor(i / (86400000 / step));
      return off[day] ? 0 : (hour >= 16 && hour <= 23 ? 1 : hour >= 10 ? 0.35 : 0.05) * (0.5 + rnd());
    });
  });
  const share = (pi, i) => weights[pi].slice(0, i + 1).reduce((a, b) => a + b, 0) / Math.max(1e-9, weights[pi].reduce((a, b) => a + b, 0));
  const points = [];
  for (let i = 0; i < n; i++) {
    const p = {};
    const s = TIMELINE_KEYS.map(() => 0);
    data.players.forEach((pl, pi) => {
      // Startwert 40 %, der Rest wächst über den Zeitraum
      const f = 0.4 + 0.6 * share(pi, i);
      p[pl.uuid] = TIMELINE_KEYS.map((k, ki) => { const v = Math.round((pl.stats[k] || 0) * f); s[ki] += v; return v; });
    });
    points.push({ t: end - (n - 1 - i) * step, s, p });
  }
  return points;
}

module.exports = { demoEntries, demoModpack, demoPrevious };
