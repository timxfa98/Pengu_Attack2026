// Titel (Hall of Fame) und eigene Erfolge – wird im Browser und von scripts/sync.js genutzt.
// Wer in welcher Kategorie vorne liegt, bekommt einen Titel: [Kategorie, Titel, Bedeutung]
const AWARDS = [
  ['playTicks', 'Dauerzocker', 'Hat von allen die meiste Zeit auf dem Server verbracht.'],
  ['distanceCm', 'Weltenbummler', 'Hat die größte Strecke zurückgelegt – egal ob zu Fuß, geflogen oder geritten.'],
  ['minedTotal', 'Maulwurf', 'Hat die meisten Blöcke abgebaut.'],
  ['placedTotal', 'Baumeister', 'Hat die meisten Blöcke platziert.'],
  ['mobKills', 'Monsterjäger', 'Hat die meisten Mobs besiegt.'],
  ['diamonds', 'Diamantenfinder', 'Hat die meisten Diamanterze abgebaut.'],
  ['elytraCm', 'Flugass', 'Ist die weiteste Strecke mit der Elytra geflogen.'],
  ['logs', 'Holzfäller', 'Hat die meisten Baumstämme gefällt.'],
  ['deaths', 'Pechvogel', 'Ist am häufigsten gestorben.'],
  ['jumps', 'Känguru', 'Ist am häufigsten gesprungen.'],
  ['fishCaught', 'Angelprofi', 'Hat die meisten Fische geangelt.'],
  ['trades', 'Händlerseele', 'Hat am häufigsten mit Dorfbewohnern gehandelt.'],
];
const TIER_INFO = {
  bronze: 'Bronze – der Einstieg, schafft man nebenbei.',
  silber: 'Silber – braucht schon etwas Einsatz.',
  gold: 'Gold – für die Fleißigen.',
  diamant: 'Diamant – die seltensten Erfolge.',
};
// Eigene Erfolge: freigeschaltet, sobald `value(p)` das Ziel erreicht
const TIERS = { bronze: 'var(--copper)', silber: 'var(--iron)', gold: 'var(--gold)', diamant: 'var(--diamond)' };
const H = 72000; // Ticks pro Stunde
const ACHIEVEMENTS = [
  { title: 'Erste Schritte', desc: '10 Minuten gespielt', icon: 'block/oak_sapling', tier: 'bronze', key: 'playTicks', goal: H / 6, format: 'time' },
  { title: 'Stammgast', desc: '10 Stunden gespielt', icon: 'item/clock_00', tier: 'silber', key: 'playTicks', goal: 10 * H, format: 'time' },
  { title: 'Dauerbrenner', desc: '50 Stunden gespielt', icon: 'item/blaze_powder', tier: 'gold', key: 'playTicks', goal: 50 * H, format: 'time' },
  { title: 'Wanderer', desc: '1 km zurückgelegt', icon: 'item/leather_boots', tier: 'bronze', key: 'distanceCm', goal: 1e5, format: 'dist' },
  { title: 'Weltreisender', desc: '10 km zurückgelegt', icon: 'item/compass_00', tier: 'silber', key: 'distanceCm', goal: 1e6, format: 'dist' },
  { title: 'Marathon', desc: '42,2 km zurückgelegt', icon: 'item/golden_boots', tier: 'gold', key: 'distanceCm', goal: 4.2195e6, format: 'dist' },
  { title: 'Pilot', desc: '10 km mit der Elytra geflogen', icon: 'item/elytra', tier: 'diamant', key: 'elytraCm', goal: 1e6, format: 'dist' },
  { title: 'Känguru', desc: '5.000 Sprünge', icon: 'item/rabbit_foot', tier: 'silber', key: 'jumps', goal: 5000 },
  { title: 'Bergarbeiter', desc: '1.000 Blöcke abgebaut', icon: 'item/stone_pickaxe', tier: 'bronze', key: 'minedTotal', goal: 1000 },
  { title: 'Tunnelgräber', desc: '10.000 Blöcke abgebaut', icon: 'item/iron_pickaxe', tier: 'silber', key: 'minedTotal', goal: 10000 },
  { title: 'Erdbeweger', desc: '50.000 Blöcke abgebaut', icon: 'item/diamond_pickaxe', tier: 'gold', key: 'minedTotal', goal: 50000 },
  { title: 'Handwerker', desc: '1.000 Blöcke platziert', icon: 'block/oak_planks', tier: 'bronze', key: 'placedTotal', goal: 1000 },
  { title: 'Architekt', desc: '10.000 Blöcke platziert', icon: 'block/bricks', tier: 'gold', key: 'placedTotal', goal: 10000 },
  { title: 'Glitzerfund', desc: 'Ein Diamanterz abgebaut', icon: 'item/diamond', tier: 'silber', key: 'diamonds', goal: 1 },
  { title: 'Diamantenfieber', desc: '64 Diamanterze abgebaut', icon: 'block/diamond_block', tier: 'diamant', key: 'diamonds', goal: 64 },
  { title: 'Netherit-Jäger', desc: '4 Antiken Schrott gefunden', icon: 'item/netherite_scrap', tier: 'gold', key: 'debris', goal: 4 },
  { title: 'Holzfäller', desc: '500 Holz gefällt', icon: 'item/iron_axe', tier: 'bronze', key: 'logs', goal: 500 },
  { title: 'Monsterjäger', desc: '100 Mobs besiegt', icon: 'item/iron_sword', tier: 'bronze', key: 'mobKills', goal: 100 },
  { title: 'Schlächter', desc: '1.000 Mobs besiegt', icon: 'item/diamond_sword', tier: 'gold', key: 'mobKills', goal: 1000 },
  { title: 'Bossbezwinger', desc: 'Einen Boss besiegt', icon: 'item/nether_star', tier: 'diamant', key: 'bossKills', goal: 1 },
  { title: 'Unverwundbar', desc: '5 Stunden gespielt, ohne zu sterben', icon: 'item/totem_of_undying', tier: 'diamant',
    value: (p) => (p.stats.deaths ? 0 : p.stats.playTicks), goal: 5 * H, format: 'time' },
  { title: 'Pechvogel', desc: '25 Mal gestorben', icon: 'item/bone', tier: 'bronze', key: 'deaths', goal: 25 },
  { title: 'Angler', desc: '25 Fische geangelt', icon: 'item/fishing_rod', tier: 'bronze', key: 'fishCaught', goal: 25 },
  { title: 'Züchter', desc: '25 Tiere gezüchtet', icon: 'item/wheat', tier: 'bronze', key: 'animalsBred', goal: 25 },
  { title: 'Händler', desc: '50 Mal mit Dorfbewohnern gehandelt', icon: 'item/emerald', tier: 'silber', key: 'trades', goal: 50 },
  { title: 'Naschkatze', desc: '10 Kuchenstücke gegessen', icon: 'item/cake', tier: 'bronze', key: 'cake', goal: 10 },
  { title: 'Sammler', desc: '25 Fortschritte erzielt', icon: 'item/knowledge_book', tier: 'silber', key: 'advancements', goal: 25 },
  { title: 'Questanfänger', desc: 'Erste Quest abgeschlossen', icon: 'item/writable_book', tier: 'bronze', key: 'quests', goal: 1, modpack: true },
  { title: 'Questmeister', desc: '50 Quests abgeschlossen', icon: 'item/written_book', tier: 'gold', key: 'quests', goal: 50, modpack: true },
  { title: 'Questlegende', desc: '200 Quests abgeschlossen', icon: 'item/enchanted_book', tier: 'diamant', key: 'quests', goal: 200, modpack: true },
];
const achievementValue = (a, p) => (a.value ? a.value(p) : p.stats[a.key] || 0);
// Server-Meilensteine: gemeinsame Ziele aller Spieler. Wer beim Erreichen am meisten beigetragen hat,
// bekommt den Titel dazu – und behält ihn für immer.  [Ziel, Name des Meilensteins, Titel]
const MILESTONES = [
  { key: 'playTicks', label: 'Spielzeit', goals: [[24 * H, 'Der erste Tag', 'Pionier'], [100 * H, 'Hundert Stunden', 'Stammspieler'], [500 * H, 'Fünfhundert Stunden', 'Server-Seele'], [1000 * H, 'Tausend Stunden', 'Unsterblich']] },
  { key: 'distanceCm', label: 'Strecke', goals: [[100 * 1e5, 'Erkundungstour', 'Pfadfinder'], [1000 * 1e5, 'Kontinent durchquert', 'Kartograf'], [10000 * 1e5, 'Einmal um die Welt', 'Weltumrunder']] },
  { key: 'minedTotal', label: 'Blöcke abgebaut', goals: [[10000, 'Erste Stollen', 'Steinbrecher'], [100000, 'Unterwelt durchlöchert', 'Tunnelkönig'], [1000000, 'Eine Million Blöcke', 'Weltenfresser']] },
  { key: 'placedTotal', label: 'Blöcke platziert', goals: [[10000, 'Erste Siedlung', 'Architekt'], [100000, 'Stadt gegründet', 'Stadtplaner'], [1000000, 'Eine Million Blöcke gebaut', 'Weltenschöpfer']] },
  { key: 'mobKills', label: 'Mobs besiegt', goals: [[1000, 'Nächte überstanden', 'Wächter'], [10000, 'Monsterplage beendet', 'Monsterschreck'], [50000, 'Ausrottung', 'Apokalypse']] },
  { key: 'bossKills', label: 'Bosse besiegt', goals: [[1, 'Erster Boss', 'Bossbezwinger'], [10, 'Zehn Bosse', 'Titanenschreck']] },
  { key: 'diamonds', label: 'Diamanterze', goals: [[100, 'Diamantenrausch', 'Juwelier'], [1000, 'Diamantenmine', 'Diamantenbaron']] },
  { key: 'fishCaught', label: 'Fische geangelt', goals: [[500, 'Volle Netze', 'Fischerkönig']] },
  { key: 'trades', label: 'Handel', goals: [[1000, 'Blühender Handel', 'Handelsfürst']] },
  { key: 'deaths', label: 'Tode', goals: [[100, 'Hundert Tode', 'Stammgast im Jenseits'], [500, 'Fünfhundert Tode', 'Phönix']] },
  { key: 'quests', label: 'Quests', modpack: true, goals: [[100, 'Hundert Quests', 'Abenteurer'], [500, 'Fünfhundert Quests', 'Questkönig'], [1000, 'Tausend Quests', 'Chronist']] },
];
const milestoneId = (key, goal) => `${key}:${goal}`;

if (typeof module !== 'undefined') module.exports = { AWARDS, TIERS, TIER_INFO, ACHIEVEMENTS, achievementValue, MILESTONES, milestoneId };
