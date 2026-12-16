// Liest die Daten der FTB-Mods (Quests, Teams, Chunks) und bereitet sie auf.
// Erwartete Struktur im Cache-Ordner (s. scripts/sync.js):
//   ftb/chapters/*.json5     Kapitel mit Quests          (config/ftbquests/quests/chapters)
//   ftb/lang/**/*.json5      englische Quest-Namen       (config/ftbquests/quests/lang/en_us)
//   ftb/progress/*.json5     Quest-Fortschritt pro Team  (world/ftbquests)
//   ftb/teams/{player,party}/*.json5                     (world/ftbteams)
//   ftb/chunks/*.json5       beanspruchte Chunks pro Team (world/ftbchunks)
const fs = require('fs');
const path = require('path');
const JSON5 = require('json5');

const readJson5 = (file) => {
  try {
    return JSON5.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};
const filesIn = (dir) => {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesIn(path.join(dir, e.name)) : e.name.endsWith('.json5') ? [path.join(dir, e.name)] : []);
};

// FTB speichert IDs in den Kapiteln hexadezimal, im Fortschritt aber als (vorzeichenbehaftete) Dezimalzahl
const hexToDec = (hex) => BigInt.asIntN(64, BigInt('0x' + hex)).toString();

// Quest-Texte sind teils Minecraft-Textkomponenten ('{"translate": "..."}') oder enthalten Farbcodes
function cleanText(value, translate) {
  if (typeof value !== 'string' || !value) return null;
  let text = value;
  if (text.trim().startsWith('{')) {
    try {
      const comp = JSON.parse(text);
      text = comp.text || translate(comp.translate) || '';
    } catch {
      // kein JSON – Text so übernehmen
    }
  }
  text = text.replace(/[&§][0-9a-fk-or]/gi, '').trim();
  return text || null;
}

// Freitext-Zeilen einer Quest-Beschreibung: Bilder, Seitenumbrüche und leere Zeilen weglassen
function descLines(value, translate, limit = 8) {
  const list = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
  return list.map((line) => cleanText(String(line).replace(/\{(image|@pagebreak)[^}]*\}/gi, ''), translate))
    .filter((line) => line && !/^[-=_*\s]+$/.test(line)).slice(0, limit);
}

const qty = (n) => (n > 1 ? `${n}× ` : '');
// Lesbare Beschreibung einer Aufgabe bzw. Belohnung
function describeTask(t, names) {
  const own = names.title('task', t.id, cleanText(t.title, names.translate));
  if (own) return own;
  const item = typeof t.item === 'string' ? t.item : t.item?.id;
  switch ((t.type || '').replace(/^ftbquests:/, '')) {
    case 'item': return item ? `${qty(Number(t.count || t.item?.count || 1))}${names.itemName(item)} beschaffen` : 'Gegenstand beschaffen';
    case 'kill': return `${qty(Number(t.value || 1))}${names.entityName(t.entity || '')} besiegen`;
    case 'advancement': return `Fortschritt „${names.advancement(t.advancement || '')}“ erzielen`;
    case 'dimension': return `Dimension „${names.prettify(t.dimension || '')}“ betreten`;
    case 'biome': return `Biom „${names.prettify(t.biome || '')}“ besuchen`;
    case 'structure': return `Bauwerk „${names.prettify(t.structure || '')}“ finden`;
    case 'xp': return `${t.value || 1} ${t.points ? 'Erfahrungspunkte' : 'Level'} abgeben`;
    case 'checkmark': return 'Abhaken';
    case 'observation': return 'Etwas ansehen';
    case 'location': return 'Einen Ort besuchen';
    case 'stat': return 'Statistik erreichen';
    case 'fluid': return `Flüssigkeit „${names.prettify(t.fluid || '')}“ abgeben`;
    case 'stage': return 'Spielabschnitt freischalten';
    default: return item ? names.itemName(item) : null;
  }
}
function describeReward(r, names) {
  const item = typeof r.item === 'string' ? r.item : r.item?.id;
  switch ((r.type || '').replace(/^ftbquests:/, '')) {
    case 'item': return item ? `${qty(Number(r.count || r.item?.count || 1))}${names.itemName(item)}` : null;
    case 'xp': return `${r.xp || r.amount || 0} Erfahrungspunkte`;
    case 'xp_levels': return `${r.xp_levels || r.amount || 0} Level`;
    case 'random': case 'loot': case 'choice': case 'all_table': return 'Belohnung aus einer Beutetabelle';
    case 'command': return null;
    default: return item ? names.itemName(item) : null;
  }
}

// full: komplette Beschreibungen, Aufgaben und Belohnungen (fürs Wiki) statt gekürzter Fassung
function readModpack(dir, { name, itemName, text, entityName = (id) => id, advancement = (id) => id, prettify = (id) => id, full = false }) {
  const lim = full ? Infinity : 8;
  const langMap = {};
  for (const file of filesIn(path.join(dir, 'lang'))) Object.assign(langMap, readJson5(file) || {});
  // Übersetzungsschlüssel: erst Quest-Sprachdatei, dann Minecraft, sonst letzter Teil lesbar gemacht
  const translate = (key) => (key ? langMap[key] || text(key) || itemName(key.split('.').pop()) : null);
  const title = (kind, hex, fallback) => cleanText(langMap[`${kind}.${hex}.title`], translate) || fallback;
  const names = { translate, itemName, entityName, advancement, prettify: (id) => prettify(String(id).split(':').pop()), title: (kind, hex, fallback) => title(kind, hex, fallback) };

  // Kapitelgruppen: Reihenfolge der Gruppen im Questbuch und ihre Überschriften
  const groupFile = readJson5(path.join(dir, 'chapter_groups.json5'));
  const groupList = Array.isArray(groupFile?.chapter_groups) ? groupFile.chapter_groups : [];
  const groups = new Map(groupList.map((g, i) => [String(g.id), { order: i, title: title('chapter_group', g.id, cleanText(g.title, translate) || '') }]));

  const chapters = filesIn(path.join(dir, 'chapters')).map((file) => {
    const ch = readJson5(file);
    if (!ch || !Array.isArray(ch.quests)) return null;
    const quests = ch.quests.map((q) => {
      const item = q.tasks?.[0]?.item?.id || q.tasks?.[0]?.item || q.icon?.id || null;
      const icon = q.icon?.id || (typeof item === 'string' ? item : null);
      const subtitle = cleanText(langMap[`quest.${q.id}.quest_subtitle`], translate) || cleanText(q.subtitle, translate);
      const desc = descLines(langMap[`quest.${q.id}.quest_desc`] || q.description, translate, full ? Infinity : 8);
      const tasks = (q.tasks || []).map((t) => describeTask(t, names)).filter(Boolean).slice(0, lim);
      const rewards = (q.rewards || []).map((r) => describeReward(r, names)).filter(Boolean).slice(0, full ? Infinity : 6);
      return { id: hexToDec(q.id), ...(full ? { deps: (q.dependencies || []).map((d) => hexToDec(String(d))), items: (q.tasks || []).map((t) => (typeof t.item === 'string' ? t.item : t.item?.id)).filter(Boolean) } : {}), title: title('quest', q.id, cleanText(q.title, translate) || (icon ? itemName(icon) : 'Quest')), icon, subtitle, desc, tasks, rewards };
    });
    return {
      id: hexToDec(ch.id),
      title: title('chapter', ch.id, cleanText(ch.title, translate) || ch.filename || 'Kapitel'),
      icon: ch.icon?.id || quests[0]?.icon || null,
      order: ch.order_index ?? 999,
      group: groups.get(String(ch.group || ''))?.title || '',
      groupOrder: groups.get(String(ch.group || ''))?.order ?? -1,
      quests,
    };
  }).filter((c) => c && c.quests.length).sort((a, b) => a.groupOrder - b.groupOrder || a.order - b.order);

  const progress = {};
  for (const file of filesIn(path.join(dir, 'progress'))) {
    const data = readJson5(file);
    if (data) progress[path.basename(file, '.json5')] = data.completed || {};
  }

  const chunks = {};
  for (const file of filesIn(path.join(dir, 'chunks'))) {
    const data = readJson5(file);
    if (!data) continue;
    // Pro Dimension eine Liste beanspruchter Chunks; dauerhaft geladene haben ein force_loaded-Feld
    const list = Object.values(data.chunks || {}).flatMap((v) => (Array.isArray(v) ? v : Object.values(v || {})));
    chunks[path.basename(file, '.json5')] = {
      claimed: list.length,
      forceLoaded: list.filter((c) => c && (c.force_loaded || c.forceLoaded)).length,
      maxClaims: data.max_claim_chunks || 0,
    };
  }

  const teams = [];
  for (const file of filesIn(path.join(dir, 'teams'))) {
    const t = readJson5(file);
    if (!t || !['player', 'party'].includes(t.type)) continue;
    const props = t.properties || {};
    const members = Object.entries(t.ranks || {}).filter(([, rank]) => ['owner', 'officer', 'member'].includes(rank)).map(([uuid]) => uuid);
    teams.push({
      id: t.id,
      type: t.type,
      name: cleanText(props['ftbteams:display_name'], translate) || t.player_name || t.id.slice(0, 8),
      color: props['ftbteams:color'] || '#7cc94f',
      members,
      completed: progress[t.id] || {},
      ...(chunks[t.id] || { claimed: 0, forceLoaded: 0, maxClaims: 0 }),
    });
  }

  return { name, chapters, teams };
}

// Rohmodell (aus Dateien oder Demo) -> fertige Daten fürs Dashboard
function summarizeModpack(model) {
  const questInfo = new Map();
  for (const ch of model.chapters) for (const q of ch.quests) questInfo.set(q.id, { ...q, chapter: ch });
  const chapterInfo = new Map(model.chapters.map((c) => [c.id, c]));
  const totalQuests = questInfo.size;

  // Spieler, die in einer Party sind, zählen für die Party – ihr Einzel-Team ist dann leer
  const inParty = new Set(model.teams.filter((t) => t.type === 'party').flatMap((t) => t.members));
  const teams = model.teams.filter((t) => t.type === 'party' || !inParty.has(t.id));

  const events = [];
  const teamSummaries = teams.map((t) => {
    const done = Object.entries(t.completed).filter(([id]) => questInfo.has(id));
    for (const [id, time] of done) {
      const q = questInfo.get(id);
      events.push({ t: Number(time), kind: 'quest', teamId: t.id, title: q.title, icon: q.icon, detail: q.chapter.title, subtitle: q.subtitle, desc: q.desc, tasks: q.tasks, rewards: q.rewards });
    }
    for (const [id, time] of Object.entries(t.completed)) {
      if (chapterInfo.has(id)) events.push({ t: Number(time), kind: 'chapter', teamId: t.id, title: chapterInfo.get(id).title, icon: chapterInfo.get(id).icon, desc: [`Alle ${chapterInfo.get(id).quests.length} Quests dieses Kapitels abgeschlossen.`] });
    }
    return {
      id: t.id, type: t.type, name: t.name, color: t.color,
      members: t.type === 'player' ? [t.id] : t.members,
      questsDone: done.length,
      chaptersDone: Object.keys(t.completed).filter((id) => chapterInfo.has(id)).length,
      claimed: t.claimed, forceLoaded: t.forceLoaded, maxClaims: t.maxClaims,
      lastQuest: done.length ? Math.max(...done.map(([, time]) => Number(time))) : null,
    };
  }).sort((a, b) => b.questsDone - a.questsDone);

  const chapters = model.chapters.map((ch) => {
    const perTeam = teamSummaries.map((t) => {
      const raw = teams.find((x) => x.id === t.id).completed;
      return { team: t.name, color: t.color, done: ch.quests.filter((q) => raw[q.id]).length };
    }).sort((a, b) => b.done - a.done);
    return { id: ch.id, title: ch.title, icon: ch.icon, group: ch.group || '', total: ch.quests.length, best: perTeam[0] || null, started: perTeam.filter((p) => p.done).length, teams: perTeam.filter((p) => p.done) };
  });

  const playerTeam = {};
  for (const t of teamSummaries) for (const uuid of t.members) playerTeam[uuid] = t.id;

  return {
    name: model.name,
    totalQuests,
    totalChapters: chapters.length,
    questsDone: teamSummaries.reduce((a, t) => a + t.questsDone, 0),
    claimed: teamSummaries.reduce((a, t) => a + t.claimed, 0),
    forceLoaded: teamSummaries.reduce((a, t) => a + t.forceLoaded, 0),
    chapters,
    teams: teamSummaries,
    events: events.sort((a, b) => b.t - a.t),
    playerTeam,
  };
}

module.exports = { readModpack, summarizeModpack };
