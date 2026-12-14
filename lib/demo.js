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
    const advancements = {};
    for (let a = int(8, 70); a > 0; a--) advancements[`minecraft:demo/adv_${a}`] = { done: true };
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

module.exports = { demoEntries };
