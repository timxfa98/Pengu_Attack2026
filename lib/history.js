// Minecraft speichert Tode, Kills usw. nur als Zähler ohne Zeitpunkt. Deshalb vergleichen
// wir jeden Abruf mit dem zuletzt veröffentlichten Stand und machen aus den Unterschieden
// Ereignisse für den Live-Feed ("ist gestorben", "hat den Enderdrachen besiegt", ...).
const { AWARDS, ACHIEVEMENTS, achievementValue, MILESTONES, milestoneId } = require('../public/shared');

const PLAYTIME_MILESTONES = [1, 5, 10, 25, 50, 100, 200, 500];
const H = 72000;

// Was ist in einem Zähler ({id: anzahl}) seit dem letzten Mal dazugekommen?
const increases = (before = {}, after = {}) => Object.entries(after)
  .map(([id, n]) => ({ id, count: n - (before[id] || 0) })).filter((x) => x.count > 0).sort((a, b) => b.count - a.count);

function leader(players, key) {
  const sorted = [...players].sort((a, b) => (b.stats[key] || 0) - (a.stats[key] || 0));
  // Nur ein eindeutiger Erster bekommt den Titel
  if (!sorted[0] || !(sorted[0].stats[key] > 0) || (sorted[1] && sorted[1].stats[key] === sorted[0].stats[key])) return null;
  return sorted[0];
}

function diffEvents(prev, cur, namer) {
  if (!prev || !Array.isArray(prev.players) || prev.demo !== cur.demo) return [];
  const before = new Map(prev.players.map((p) => [p.uuid, p]));
  const events = [];
  const modpack = !!cur.modpack;
  const metricIcon = Object.fromEntries(cur.metrics.map((m) => [m.key, m.icon]));

  for (const p of cur.players) {
    // Zeitpunkt: wann Minecraft die Datei gespeichert hat, sonst der Abruf. Genau ist das nur auf ein paar Minuten.
    const t = p.lastSeen > prev.generatedAt ? p.lastSeen : cur.generatedAt;
    const ev = (kind, extra) => events.push({ t, since: prev.generatedAt, kind, uuid: p.uuid, ...extra });
    const old = before.get(p.uuid);
    if (!old) {
      ev('join', { title: 'Zum ersten Mal auf dem Server', icon: 'item/oak_door' });
      continue;
    }
    const diff = (key) => (p.stats[key] || 0) - (old.stats[key] || 0);

    if (diff('deaths') > 0) {
      const causes = increases(old.snapshot?.killedBy, p.snapshot?.killedBy).map((c) => ({ ...c, name: namer.entity(c.id) }));
      ev('death', { count: diff('deaths'), title: causes[0]?.name || null, cause: causes[0]?.id || null, causes, icon: 'item/bone' });
    }
    // Ohne Zähler vom letzten Mal (erster Abruf nach dem Update) keine Bosse melden – sonst kämen alle alten auf einmal
    if (old.snapshot) for (const boss of increases(old.snapshot?.bosses, p.snapshot?.bosses)) {
      ev('boss', { count: boss.count, title: namer.entity(boss.id), cause: boss.id, icon: 'item/nether_star' });
    }
    if (diff('diamonds') > 0) ev('find', { count: diff('diamonds'), title: `${diff('diamonds')}× Diamanterz`, icon: 'item/diamond' });
    if (diff('debris') > 0) ev('find', { count: diff('debris'), title: `${diff('debris')}× Antiker Schrott`, icon: 'block/ancient_debris_side' });

    // Nur den höchsten überschrittenen Meilenstein melden
    const reached = PLAYTIME_MILESTONES.filter((h) => (old.stats.playTicks || 0) < h * H && p.stats.playTicks >= h * H).pop();
    if (reached) ev('playtime', { title: reached === 1 ? '1 Stunde' : `${reached} Stunden`, icon: 'item/clock_00' });
    for (const a of ACHIEVEMENTS.filter((x) => !x.modpack || modpack)) {
      if (achievementValue(a, old) < a.goal && achievementValue(a, p) >= a.goal) {
        ev('achievement', { title: a.title, icon: a.icon, tier: a.tier, desc: a.desc });
      }
    }
  }

  // Neue Hall-of-Fame-Titel
  for (const [key, title, desc] of AWARDS) {
    const now = leader(cur.players, key);
    const was = leader(prev.players, key);
    if (now && (!was || was.uuid !== now.uuid)) {
      const t = now.lastSeen > prev.generatedAt ? now.lastSeen : cur.generatedAt;
      events.push({ t, since: prev.generatedAt, kind: 'title', uuid: now.uuid, title, icon: metricIcon[key], desc, detail: was ? `hat ${was.name} überholt` : null });
    }
  }
  return events.sort((a, b) => b.t - a.t);
}

// Server-Meilensteine: einmal erreicht, bleiben Datum und Titelträger für immer gespeichert.
// Titelträger ist, wer zu diesem Zeitpunkt am meisten zur Gesamtzahl beigetragen hat.
function updateMilestones(prev, cur) {
  const old = prev && prev.demo === cur.demo && prev.milestones ? prev.milestones : null;
  const reached = { ...(old || {}) };
  const icons = Object.fromEntries(cur.metrics.map((m) => [m.key, m.icon]));
  const events = [];
  for (const m of MILESTONES) {
    if (m.modpack && !cur.modpack) continue;
    const total = cur.totals.stats[m.key] || 0;
    for (const [goal, name, title] of m.goals) {
      const id = milestoneId(m.key, goal);
      if (reached[id] || total < goal) continue;
      const top = [...cur.players].sort((a, b) => (b.stats[m.key] || 0) - (a.stats[m.key] || 0))[0];
      const mvp = top && top.stats[m.key] > 0
        ? { uuid: top.uuid, name: top.name, value: top.stats[m.key], share: Math.min(1, top.stats[m.key] / total) }
        : null;
      reached[id] = { t: cur.generatedAt, mvp };
      // Beim allerersten Abruf nach dem Update keine Flut alter Meilensteine im Feed
      if (old) events.push({ t: cur.generatedAt, kind: 'milestone', uuid: mvp?.uuid, title: name, award: title, key: m.key, goal, icon: icons[m.key] });
    }
  }
  cur.milestones = reached;
  return events;
}

// Verlauf für Diagramme: höchstens alle 30 Minuten ein Messpunkt, 90 Tage lang.
// Pro Punkt die Server-Summen und je Spieler dieselben Werte (kompakt als Liste).
const TIMELINE_KEYS = ['playTicks', 'minedTotal', 'placedTotal', 'distanceCm', 'mobKills', 'deaths'];
function updateTimeline(prev, cur) {
  const old = prev && prev.demo === cur.demo && Array.isArray(prev.timeline) ? prev.timeline : [];
  const last = old[old.length - 1];
  const point = {
    t: cur.generatedAt,
    s: TIMELINE_KEYS.map((k) => cur.totals.stats[k] || 0),
    p: Object.fromEntries(cur.players.map((p) => [p.uuid, TIMELINE_KEYS.map((k) => p.stats[k] || 0)])),
  };
  const cutoff = cur.generatedAt - 90 * 86400000;
  const keep = old.filter((x) => x.t > cutoff);
  // Jüngster Punkt wird ersetzt, solange er keine 30 Minuten alt ist – so bleibt der Verlauf aktuell, aber schlank
  if (last && cur.generatedAt - last.t < 30 * 60000 && keep.length > 1) keep.pop();
  cur.timeline = [...keep, point];
  cur.timelineKeys = TIMELINE_KEYS;
}

module.exports = { diffEvents, updateMilestones, updateTimeline, TIMELINE_KEYS };
