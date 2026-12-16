// Reiter „Wiki“: Artikel zum Modpack, automatisch erzeugte Seiten für Mods, Items, Quest-Kapitel
// und Dashboard-Erfolge sowie eine Volltextsuche über alles.
//
// Routen:  #wiki                     Startseite
//          #wiki/a/<slug>            Artikel
//          #wiki/mods | mod/<id>     Mod-Liste bzw. Mod-Seite
//          #wiki/item/<id>           Item-Seite (Rezepte, Verwendung, Quests)
//          #wiki/kapitel | kapitel/<id>
//          #wiki/suche/<text>        Suchergebnisse

const Wiki = { quests: null, index: null };

// ---------- Kleines Markdown: ## Überschrift, - Liste, **fett**, `code`, [Text](#link) ----------
function inline(text) {
  const out = [];
  const re = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(el('strong', {}, m[1]));
    else if (m[2]) out.push(el('code', {}, m[2]));
    else out.push(el('a', m[4].startsWith('#') ? { href: m[4] } : { href: m[4], target: '_blank', rel: 'noopener' }, m[3]));
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
function markdown(src) {
  const nodes = [];
  let list = null, para = [];
  const flush = () => {
    if (para.length) { nodes.push(el('p', {}, inline(para.join(' ')))); para = []; }
    if (list) { nodes.push(list); list = null; }
  };
  for (const raw of src.split('\n')) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    let m;
    if ((m = line.match(/^(#{2,3})\s+(.*)$/))) { flush(); nodes.push(el(m[1].length === 2 ? 'h2' : 'h3', { id: slugify(m[2]) }, inline(m[2]))); continue; }
    if ((m = line.match(/^[-*]\s+(.*)$/))) {
      if (para.length) { nodes.push(el('p', {}, inline(para.join(' ')))); para = []; }
      list = list || el('ul', {});
      list.append(el('li', {}, inline(m[1])));
      continue;
    }
    if (list) { nodes.push(list); list = null; }
    para.push(line);
  }
  flush();
  return nodes;
}
const slugify = (s) => s.toLowerCase().replace(/[äöüß]/g, (c) => ({ ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' })[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const has = (mod) => !!MP.mods?.[mod];
const n = (x) => Number(x).toLocaleString('de-DE');

// ---------- Artikel ----------
// Texte sind bewusst allgemein gehalten und nur dabei, wenn die passende Mod auf dem Server ist.
// Zahlen und Listen kommen live aus den Daten.
const ARTICLES = [
  {
    slug: 'willkommen', title: 'Willkommen auf penguattack2026', group: 'Allgemein',
    body: () => {
      const m = MP.meta;
      const quests = Wiki.quests?.chapters || [];
      return `Dieses Wiki sammelt alles, was man zum Modpack **${data.modpack?.name || 'FTB Evolution 2'}** auf unserem Server nachlesen kann – direkt aus den Dateien des Servers erzeugt und deshalb immer passend zum aktuellen Stand.

## Der Server auf einen Blick
- Minecraft-Version: **${m.mc}**${m.loader ? `\n- Mod-Loader: **${m.loader}**` : ''}
- Installierte Mods: **${n(m.mods.length)}** – siehe [alle Mods](#wiki/mods)
- Items im Spiel: **${n(m.counts.items)}**
- Werkbank-Rezepte: **${n(m.counts.crafting)}**, weitere Rezepte (Öfen, Maschinen …): **${n(m.counts.other)}**
- Quest-Kapitel: **${n(quests.length)}** mit **${n(quests.reduce((s, c) => s + c.quests.length, 0))}** Quests – siehe [Quest-Kapitel](#wiki/kapitel)

## So findest du dich zurecht
- Die **Suche** oben durchsucht alle Artikel, Mods, Items und Quest-Texte – auch nach Wörtern im Beschreibungstext.
- Jedes Item hat eine eigene Seite mit Rezept, weiteren Herstellungswegen, Verwendung und den Quests, in denen es vorkommt.
- Im Reiter [Crafting](#crafting) siehst du jedes Rezept in einer Werkbank wie im Spiel.
- Fortschritt und Statistiken aller Spieler findest du in der [Übersicht](#uebersicht) und unter [Modpack](#modpack).`;
    },
  },
  {
    slug: 'erste-schritte', title: 'Erste Schritte', group: 'Allgemein',
    body: () => `Ein großes Modpack kann am Anfang erschlagen. Diese Reihenfolge hat sich bewährt:

## 1. Questbuch aufschlagen
${has('ftbquests') ? 'Das Modpack führt dich mit **FTB Quests** durch die Mods. Das Questbuch öffnest du über das Symbol im Inventar (oder mit dem Questbuch-Item). Das erste Kapitel erklärt die Grundlagen und schaltet die weiteren Kapitel frei – siehe [Quests & Belohnungen](#wiki/a/quests).' : 'Schau, ob das Modpack ein Questbuch oder ein Handbuch mitbringt – dort steht meist der vorgesehene Weg.'}

## 2. Rezepte nachschlagen statt raten
${has('jei') || has('emi') ? `Mit **${has('emi') ? 'EMI' : 'JEI'}** siehst du im Inventar alle Items. Über einem Item zeigt **R** das Rezept, **U** wofür es verwendet wird.` : 'Im Inventar gibt es keine Rezeptanzeige-Mod – nutze den Reiter [Crafting](#crafting).'} Außerhalb des Spiels hilft der Reiter [Crafting](#crafting) hier im Dashboard.

## 3. Basis sichern
${has('ftbchunks') ? 'Beanspruche die Chunks deiner Basis mit **FTB Chunks**, damit niemand sonst dort abbauen oder bauen kann – siehe [Chunks beanspruchen](#wiki/a/chunks).' : 'Bau deine Basis an einem gut erreichbaren Ort und markiere ihn dir.'}

## 4. Gemeinsam spielen
${has('ftbteams') ? 'Gründe mit deinen Mitspielern ein **Team** – dann teilt ihr Quest-Fortschritt und beanspruchte Chunks, siehe [Teams](#wiki/a/teams).' : 'Sprecht euch ab, wer welche Mod übernimmt – so kommt ihr schneller voran.'}

## 5. Erst automatisieren, dann skalieren
Viele Mods bauen aufeinander auf. Lohnend ist meist: Erze verdoppeln, Holz und Stein automatisch gewinnen, Strom erzeugen – und dann größere Maschinen. Welche Mods dafür da sind, siehst du unter [alle Mods](#wiki/mods) (sortierbar nach Anzahl der Items).`,
  },
  {
    slug: 'crafting', title: 'Crafting & Rezepte', group: 'Spielmechanik',
    body: () => `Die meisten Gegenstände entstehen in der **Werkbank** (3×3 Felder) oder im **Inventar** (2×2 Felder).

## Geformte und formlose Rezepte
- **Geformt:** Die Anordnung zählt, die Form darf aber in der Werkbank verschoben werden. Ein 2×2-Rezept passt also in jede Ecke – und ins Inventar.
- **Formlos** (im Dashboard mit ⤨ markiert): Nur die Zutaten zählen, die Anordnung ist egal.

## Wechselnde Zutaten (Tags)
Viele Rezepte akzeptieren eine ganze Gruppe von Items, etwa „beliebige Bretter“ oder „beliebiger Eisenbarren“ aus verschiedenen Mods. Diese Gruppen heißen **Tags** (z. B. \`#minecraft:planks\` oder \`#c:ingots/iron\`). Im Reiter [Crafting](#crafting) wechseln solche Zutaten im Sekundentakt durch alle Möglichkeiten – wie in JEI/EMI.

## Woher die Rezepte kommen
Die Rezepte in diesem Dashboard werden direkt aus den Dateien von Minecraft ${MP.meta.mc} und den ${n(MP.meta.mods.length)} Mods auf dem Server ausgelesen. Ändert das Modpack Rezepte per **KubeJS-Skript**, ist das hier nicht immer zu sehen – im Spiel zeigt ${has('emi') ? 'EMI' : 'JEI'} immer das gültige Rezept.`,
  },
  {
    slug: 'verarbeitung', title: 'Öfen & Verarbeitung', group: 'Spielmechanik',
    body: () => {
      const counts = {};
      for (const r of MP.other) counts[r.type] = (counts[r.type] || 0) + 1;
      const vanilla = ['minecraft:smelting', 'minecraft:blasting', 'minecraft:smoking', 'minecraft:campfire_cooking', 'minecraft:stonecutting', 'minecraft:smithing_transform'];
      return `Neben der Werkbank gibt es in Minecraft weitere Stationen. Jede Item-Seite im Wiki zeigt, auf welchen Wegen ein Item entsteht.

## Stationen aus Minecraft
- **Ofen** – schmilzt Erze, brennt Ton, gart Essen (${n(counts['minecraft:smelting'] || 0)} Rezepte). Braucht Brennstoff wie Kohle oder Holz.
- **Schmelzofen** – nur für Erze, Rüstung und Werkzeuge, dafür doppelt so schnell (${n(counts['minecraft:blasting'] || 0)} Rezepte).
- **Räucherofen** – nur für Essen, doppelt so schnell (${n(counts['minecraft:smoking'] || 0)} Rezepte).
- **Lagerfeuer** – gart Essen ohne Brennstoff, aber langsam (${n(counts['minecraft:campfire_cooking'] || 0)} Rezepte).
- **Steinsäge** – macht aus einem Block Treppen, Stufen und Mauern ohne Verschnitt (${n(counts['minecraft:stonecutting'] || 0)} Rezepte).
- **Schmiedetisch** – wertet Diamant- zu Netheritausrüstung auf und bringt Rüstungsbesätze an (${n(counts['minecraft:smithing_transform'] || 0)} Rezepte).

## Maschinen aus Mods
Die häufigsten Verarbeitungsarten im Modpack:
${Object.entries(counts).filter(([t]) => !vanilla.includes(t) && !t.startsWith('minecraft:')).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([t, c]) => `- **${MP.typeName(t)}** – ${n(c)} Rezepte`).join('\n') || '- (keine)'}`;
    },
  },
  {
    slug: 'quests', title: 'Quests & Belohnungen', group: 'Modpack', mod: 'ftbquests',
    body: () => `**FTB Quests** führt dich in Kapiteln durch das Modpack. Jedes Kapitel behandelt meist eine Mod oder ein Thema.

## Aufbau einer Quest
- **Aufgaben:** z. B. ein Item beschaffen, ein Mob besiegen, einen Ort besuchen oder einfach abhaken. Item-Aufgaben erkennen das Item meist automatisch im Inventar; manche verlangen, es abzugeben.
- **Belohnungen:** Items, Erfahrung oder Beutekisten. Belohnungen musst du im Questbuch abholen.
- **Abhängigkeiten:** Eine Quest wird erst sichtbar oder freigeschaltet, wenn die vorherigen erledigt sind – die Linien im Questbuch zeigen den Weg.

## Teams
Im Team teilt ihr den Fortschritt: Erledigt einer eine Quest, gilt sie für alle${has('ftbteams') ? ' (siehe [Teams](#wiki/a/teams))' : ''}.

## Alle Kapitel
Alle Quests samt Beschreibungen, Aufgaben und Belohnungen stehen unter [Quest-Kapitel](#wiki/kapitel). Wie weit jedes Team ist, zeigt der Reiter [Modpack](#modpack).`,
  },
  {
    slug: 'chunks', title: 'Chunks beanspruchen & laden', group: 'Modpack', mod: 'ftbchunks',
    body: () => `Mit **FTB Chunks** schützt du deine Basis und hältst Maschinen am Laufen, auch wenn niemand in der Nähe ist.

## Karte öffnen
Die Weltkarte öffnest du mit **M** (Standardbelegung). Rechts oben auf dem Bildschirm zeigt die Minikarte die Umgebung.

## Chunks beanspruchen
- Auf der Karte mit **Linksklick und Ziehen** Chunks beanspruchen, mit **Rechtsklick und Ziehen** wieder freigeben.
- Beanspruchte Chunks sind geschützt: Andere Spieler können dort nicht abbauen, bauen oder Kisten öffnen (sofern du sie nicht als Verbündete einträgst).
- Wie viele Chunks du beanspruchen darfst, legt der Server fest.

## Chunks dauerhaft laden
Beanspruchte Chunks kannst du zusätzlich **dauerhaft laden** (Force-Load, auf der Karte mit gedrückter **Umschalttaste** und Linksklick). Dann laufen Maschinen und Farmen dort weiter, auch wenn du weit weg oder offline bist. Weil das den Server belastet, ist die Anzahl begrenzt.

Wie viele Chunks jedes Team beansprucht und lädt, steht im Reiter [Modpack](#modpack).`,
  },
  {
    slug: 'teams', title: 'Teams', group: 'Modpack', mod: 'ftbteams',
    body: () => `Mit **FTB Teams** schließt ihr euch zusammen. Ein Team teilt Quest-Fortschritt${has('ftbchunks') ? ', beanspruchte Chunks' : ''} und Freigaben.

## Team gründen und einladen
- \`/ftbteams party create <Name>\` gründet ein Team.
- \`/ftbteams party invite <Spieler>\` lädt jemanden ein; die Einladung wird über die Nachricht im Chat angenommen.
- \`/ftbteams party leave\` verlässt das Team wieder.

## Gut zu wissen
- Jeder Spieler ist anfangs in seinem eigenen „Ein-Personen-Team“.
- Wer ein Team verlässt, nimmt den gemeinsamen Fortschritt nicht mit.`,
  },
  {
    slug: 'ultimine', title: 'Ultimine – viele Blöcke auf einmal', group: 'Modpack', mod: 'ftbultimine',
    body: () => `Mit **FTB Ultimine** baust du zusammenhängende gleiche Blöcke auf einmal ab – ganze Erzadern oder Baumstämme.

- Halte die **Ultimine-Taste** gedrückt (Standard: die Taste links neben der 1, auf deutschen Tastaturen **^**) und baue einen Block ab.
- Die Umrisse zeigen vorher, welche Blöcke mitgenommen werden.
- Das kostet zusätzlich Hunger – nimm genug Essen mit.
- Die Taste lässt sich in den Steuerungs-Einstellungen ändern.`,
  },
  {
    slug: 'rezeptanzeige', title: 'Rezepte im Spiel nachschlagen', group: 'Modpack', mod: ['jei', 'emi'],
    body: () => `Im Spiel zeigt **${has('emi') ? 'EMI' : 'JEI'}** rechts im Inventar alle Items.

- **R** über einem Item: Wie wird es hergestellt?
- **U** über einem Item: Wofür wird es verwendet?
- Ins Suchfeld tippen filtert die Liste; **@modname** zeigt nur Items einer Mod.
- Mit **Rücktaste** oder **Esc** zurück.

Außerhalb des Spiels geht dasselbe im Reiter [Crafting](#crafting) – sogar mit derselben @mod-Suche.`,
  },
  {
    slug: 'wegsteine', title: 'Wegsteine', group: 'Modpack', mod: 'waystones',
    body: () => `**Waystones** sind Teleportpunkte. Ein gefundener oder gebauter Wegstein wird mit **Rechtsklick** aktiviert und bekommt einen Namen. Von jedem Wegstein aus kannst du zu allen aktivierten Wegsteinen reisen – je nach Einstellung kostet das Erfahrung. Mit **Warp-Schriftrollen** oder dem **Warp-Stein** geht das auch unterwegs.`,
  },
  {
    slug: 'rucksaecke', title: 'Rucksäcke', group: 'Modpack', mod: 'sophisticatedbackpacks',
    body: () => `**Sophisticated Backpacks** fügt Rucksäcke in mehreren Stufen hinzu (Leder, Eisen, Gold, Diamant, Netherit) – jede Stufe hat mehr Platz.

- Rucksack in der Hand: **Rechtsklick** öffnet ihn. Auf dem Rücken getragen öffnet ihn die Rucksack-Taste (Standard **B**).
- Mit **Upgrades** sammelt er Items automatisch ein, sortiert, füttert dich oder schmilzt sogar Erze.
- Ein Rucksack kann als Block abgestellt werden (Umschalttaste + Rechtsklick auf den Boden).`,
  },
  // Aus den Dashboard-Daten erzeugt
  {
    slug: 'erfolge', title: 'Dashboard-Erfolge', group: 'Dashboard',
    body: () => `Das Dashboard vergibt eigene Erfolge – unabhängig von den Minecraft-Fortschritten. Sie erscheinen im Spielerprofil.

${Object.entries(TIER_INFO).map(([tier, info]) => `## ${tier[0].toUpperCase() + tier.slice(1)}\n${info}\n\n${ACHIEVEMENTS.filter((x) => x.tier === tier).map((x) => `- **${x.title}** – ${x.desc}`).join('\n')}`).join('\n\n')}`,
  },
  {
    slug: 'titel', title: 'Hall-of-Fame-Titel', group: 'Dashboard',
    body: () => `Wer in einer Kategorie auf Platz 1 liegt, trägt den passenden Titel – bis ihn jemand überholt.

${AWARDS.map(([key, title, desc]) => `- **${title}** – ${desc}`).join('\n')}`,
  },
  {
    slug: 'meilensteine', title: 'Server-Meilensteine', group: 'Dashboard',
    body: () => `Server-Meilensteine sind gemeinsame Ziele aller Spieler. Wer beim Erreichen am meisten beigetragen hat, bekommt den Titel **für immer**.

${MILESTONES.map((m) => `## ${m.label}\n${m.goals.map(([goal, name, title]) => {
    const st = data.milestones?.[milestoneId(m.key, goal)];
    return `- **${name}** (${typeof goalText === 'function' ? goalText(m.key, goal) : goal}) – Titel „${title}“${st ? ` – erreicht am ${new Date(st.t).toLocaleDateString('de-DE')}${st.mvp ? `, geht an ${st.mvp.name}` : ''}` : ''}`;
  }).join('\n')}`).join('\n\n')}`,
  },
];
const articles = () => ARTICLES.filter((a) => !a.mod || [a.mod].flat().some(has));

// ---------- Suche ----------
function buildIndex() {
  const docs = [];
  const add = (type, title, text, href, icon) => docs.push({ type, title, text, href, icon, lt: title.toLowerCase(), lx: text.toLowerCase() });
  for (const a of articles()) {
    const text = a.body().replace(/[*`#]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
    add('Artikel', a.title, text, `#wiki/a/${a.slug}`);
  }
  for (const m of MP.meta.mods) add('Mod', m.name, `${m.description} ${m.authors} ${m.id}`, `#wiki/mod/${m.id}`);
  for (const c of Wiki.quests?.chapters || []) {
    add('Quest-Kapitel', c.title, c.quests.map((q) => q.title).join(' · '), `#wiki/kapitel/${c.id}`, c.icon);
    for (const q of c.quests) {
      add('Quest', q.title, [q.subtitle, ...(q.desc || []), ...(q.tasks || []), ...(q.rewards || [])].filter(Boolean).join(' · '), `#wiki/kapitel/${c.id}/${q.id}`, q.icon);
    }
  }
  for (const [id, [name, ns]] of Object.entries(MP.items)) add('Item', name, `${id} ${MP.modName(ns)}`, `#wiki/item/${encodeURIComponent(id)}`, id);
  Wiki.index = docs;
}

function search(q) {
  const terms = q.toLowerCase().split(/\s+/).filter((t) => t.length > 1 || /\d/.test(t));
  if (!terms.length) return [];
  const typeBoost = { Artikel: 30, Mod: 25, 'Quest-Kapitel': 20, Quest: 10, Item: 0 };
  const hits = [];
  for (const d of Wiki.index) {
    let score = 0;
    for (const t of terms) {
      const inTitle = d.lt.includes(t);
      if (!inTitle && !d.lx.includes(t)) { score = -1; break; }
      score += inTitle ? (d.lt.startsWith(t) ? 60 : 40) : 10;
    }
    if (score < 0) continue;
    if (d.lt === q.toLowerCase()) score += 100;
    hits.push([score + typeBoost[d.type] - d.title.length * 0.05, d]);
  }
  return hits.sort((a, b) => b[0] - a[0]).map((h) => h[1]);
}

// Textausschnitt rund um den ersten Treffer, Suchwörter hervorgehoben
function snippet(d, terms) {
  const lx = d.lx;
  const pos = Math.max(0, Math.min(...terms.map((t) => { const i = lx.indexOf(t); return i < 0 ? Infinity : i; })) - 60);
  const start = Number.isFinite(pos) ? pos : 0;
  const text = (start > 0 ? '… ' : '') + d.text.slice(start, start + 220) + (d.text.length > start + 220 ? ' …' : '');
  const re = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return text.split(re).map((part, i) => (i % 2 ? el('mark', {}, part) : part));
}

// ---------- Seiten ----------
const crumbs = (...parts) => el('nav', { class: 'crumbs', 'aria-label': 'Pfad' }, [el('a', { href: '#wiki' }, 'Wiki'), ...parts.flatMap((p) => [' › ', p.href ? el('a', { href: p.href }, p.label) : el('span', {}, p.label)])]);
const smallIcon = (id) => (id && MP.items[id] ? el('span', { class: 'mc-slot sm' }, MP.icon(id)) : null);

function pageHome() {
  const chapters = Wiki.quests?.chapters || [];
  const groups = {};
  for (const a of articles()) (groups[a.group] = groups[a.group] || []).push(a);
  const topMods = [...MP.meta.mods].sort((a, b) => b.items - a.items).slice(0, 12);
  return [
    el('div', { class: 'wiki-hero' }, [
      el('h2', {}, `Wiki zu ${data.modpack?.name || 'FTB Evolution 2'}`),
      el('p', { class: 'muted' }, `${n(articles().length)} Artikel · ${n(MP.meta.mods.length)} Mods · ${n(MP.meta.counts.items)} Items · ${n(chapters.reduce((s, c) => s + c.quests.length, 0))} Quests`),
    ]),
    el('div', { class: 'wiki-cards' }, Object.entries(groups).map(([g, list]) => el('div', { class: 'card wiki-card' }, [
      el('h3', {}, g),
      el('ul', {}, list.map((a) => el('li', {}, el('a', { href: `#wiki/a/${a.slug}` }, a.title)))),
    ]))),
    el('section', {}, [
      el('div', { class: 'section-head' }, [el('h2', {}, 'Größte Mods'), el('p', {}, el('a', { href: '#wiki/mods' }, `Alle ${MP.meta.mods.length} Mods ansehen →`))]),
      el('div', { class: 'mod-grid' }, topMods.map(modCard)),
    ]),
    chapters.length ? el('section', {}, [
      el('div', { class: 'section-head' }, [el('h2', {}, 'Quest-Kapitel'), el('p', {}, el('a', { href: '#wiki/kapitel' }, 'Alle Kapitel →'))]),
      el('div', { class: 'chapter-list' }, chapters.slice(0, 12).map(chapterCard)),
    ]) : null,
  ];
}

function modCard(m) {
  return el('a', { class: 'card mod-card', href: `#wiki/mod/${m.id}` }, [
    m.logo ? el('img', { class: 'mod-logo', src: MP.base + m.logo, alt: '', loading: 'lazy' }) : el('span', { class: 'mod-logo none' }, m.name.slice(0, 1)),
    el('div', {}, [el('strong', {}, m.name), el('div', { class: 'muted small' }, `${n(m.items || 0)} Items${m.version ? ` · ${m.version}` : ''}`)]),
  ]);
}
function chapterCard(c) {
  return el('a', { class: 'card chapter-card', href: `#wiki/kapitel/${c.id}` }, [smallIcon(c.icon), el('span', {}, c.title), el('span', { class: 'muted small' }, `${c.quests.length} Quests`)]);
}

function pageArticle(slug) {
  const a = articles().find((x) => x.slug === slug);
  if (!a) return pageMissing();
  return [crumbs({ label: a.group }, { label: a.title }), el('article', { class: 'card wiki-article' }, [el('h1', {}, a.title), ...markdown(a.body())])];
}

function pageMods() {
  const sort = Wiki.modSort || 'name';
  const list = [...MP.meta.mods].sort((a, b) => (sort === 'items' ? b.items - a.items : a.name.localeCompare(b.name, 'de')));
  return [
    crumbs({ label: 'Mods' }),
    el('div', { class: 'section-head' }, [
      el('h2', {}, `Alle Mods (${list.length})`),
      el('div', { class: 'chips' }, [['name', 'A–Z'], ['items', 'Meiste Items']].map(([k, l]) => el('button', { class: `chip ${sort === k ? 'active' : ''}`, onclick: () => { Wiki.modSort = k; renderWiki(); } }, l))),
    ]),
    el('div', { class: 'mod-grid' }, list.map(modCard)),
  ];
}

function pageMod(id) {
  const m = MP.mods[id];
  if (!m) return pageMissing();
  const items = Object.keys(MP.items).filter((x) => MP.modOf(x) === id).sort((a, b) => MP.name(a).localeCompare(MP.name(b), 'de'));
  const crafts = MP.crafting.filter((r) => r.id.startsWith(id + ':')).length;
  const types = {};
  for (const r of MP.other) if (r.type.startsWith(id + ':')) types[r.type] = (types[r.type] || 0) + 1;
  const chapters = (Wiki.quests?.chapters || []).filter((c) => c.quests.some((q) => (q.items || [q.icon]).some((x) => x && x.startsWith(id + ':'))));
  return [
    crumbs({ label: 'Mods', href: '#wiki/mods' }, { label: m.name }),
    el('article', { class: 'card wiki-article' }, [
      el('div', { class: 'mod-title' }, [
        m.logo ? el('img', { class: 'mod-logo big', src: MP.base + m.logo, alt: '' }) : null,
        el('div', {}, [el('h1', {}, m.name), el('div', { class: 'muted small' }, [m.id, m.version ? ` · Version ${m.version}` : '', m.authors ? ` · von ${m.authors}` : ''])]),
      ]),
      m.description ? el('div', { class: 'mod-desc' }, m.description.split(/\n+/).map((p) => el('p', {}, p))) : el('p', { class: 'muted' }, 'Keine Beschreibung hinterlegt.'),
      m.url && /^https?:/.test(m.url) ? el('p', {}, el('a', { href: m.url, target: '_blank', rel: 'noopener' }, 'Website der Mod ↗')) : null,
      el('ul', { class: 'facts' }, [
        el('li', {}, [el('strong', {}, n(items.length)), ' Items']),
        el('li', {}, [el('strong', {}, n(crafts)), ' Werkbank-Rezepte']),
        ...Object.entries(types).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t, c]) => el('li', {}, [el('strong', {}, n(c)), ` × ${MP.typeName(t)}`])),
      ]),
      chapters.length ? el('div', {}, [el('h2', {}, 'Quests dazu'), el('div', { class: 'chapter-list' }, chapters.map(chapterCard))]) : null,
      items.length ? el('div', {}, [el('h2', {}, `Items (${n(items.length)})`), wikiItemGrid(items)]) : null,
    ]),
  ];
}

// Item-Raster, das bei vielen Items stückweise nachlädt – so ist jedes Item ohne Suche erreichbar
function wikiItemGrid(ids, step = 400) {
  const grid = el('div', { class: 'slot-grid' });
  const box = el('div', {}, grid);
  let shown = 0;
  const more = () => {
    grid.append(...ids.slice(shown, shown + step).map((id) => itemSlot(id, { onclick: () => { location.hash = `#wiki/item/${encodeURIComponent(id)}`; } })));
    shown = Math.min(ids.length, shown + step);
    box.querySelector('.more')?.remove();
    if (shown < ids.length) box.append(el('button', { class: 'chip more', onclick: more }, `Mehr anzeigen (${n(ids.length - shown)} weitere)`));
  };
  more();
  return box;
}

function pageItem(id) {
  if (!MP.items[id]) return pageMissing();
  const recipes = MP.byOut.get(id) || [];
  const others = MP.otherByOut.get(id) || [];
  const uses = [...new Set([...(MP.usedIn.get(id) || [])].flatMap((r) => (r.out ? [r.out] : r.outs.map((o) => o[0]))))].filter((x) => MP.items[x] && x !== id);
  const tags = [...(MP.tagsOf.get(id) || [])].sort();
  const quests = (Wiki.quests?.chapters || []).flatMap((c) => c.quests.filter((q) => (q.items || []).includes(id) || q.icon === id).map((q) => ({ c, q })));
  const ns = MP.modOf(id);
  return [
    crumbs({ label: MP.modName(ns), href: `#wiki/mod/${ns}` }, { label: MP.name(id) }),
    el('article', { class: 'card wiki-article' }, [
      el('div', { class: 'item-head' }, [
        el('span', { class: 'mc-slot big' }, MP.icon(id)),
        el('div', {}, [el('h1', {}, MP.name(id)), el('div', { class: 'muted small' }, [id, ' · aus ', el('a', { href: `#wiki/mod/${ns}` }, MP.modName(ns))])]),
      ]),
      el('h2', {}, 'Herstellung'),
      recipes.length ? recipePager(recipes) : null,
      others.length ? el('div', { class: 'other-recipes' }, others.slice(0, 16).map(otherRecipe)) : null,
      !recipes.length && !others.length ? el('p', { class: 'muted' }, 'Für dieses Item gibt es kein Rezept – es wird gefunden, abgebaut, von Mobs fallen gelassen oder auf anderem Weg gewonnen.') : null,
      quests.length ? el('div', {}, [el('h2', {}, 'Kommt in Quests vor'), el('ul', {}, quests.slice(0, 30).map(({ c, q }) => el('li', {}, [el('a', { href: `#wiki/kapitel/${c.id}/${q.id}` }, q.title), el('span', { class: 'muted' }, ` – ${c.title}`)])))]) : null,
      uses.length ? el('div', {}, [el('h2', {}, `Verwendet für (${n(uses.length)})`), wikiItemGrid(uses, 120)]) : null,
      tags.length ? el('div', {}, [el('h2', {}, 'Gehört zu den Gruppen (Tags)'), el('div', { class: 'chips' }, tags.map((t) => el('code', { class: 'tag' }, `#${t}`)))]) : null,
    ]),
  ];
}

function pageChapters() {
  const chapters = Wiki.quests?.chapters || [];
  return [
    crumbs({ label: 'Quest-Kapitel' }),
    el('div', { class: 'section-head' }, [el('h2', {}, `Quest-Kapitel (${chapters.length})`), Wiki.quests?.demo ? el('p', {}, 'Beispieldaten') : null]),
    chapters.length ? el('div', { class: 'chapter-list' }, chapters.map(chapterCard)) : el('p', { class: 'empty' }, 'Keine Quests gefunden.'),
  ];
}

function pageChapter(id, questId) {
  const c = (Wiki.quests?.chapters || []).find((x) => String(x.id) === id);
  if (!c) return pageMissing();
  const node = [
    crumbs({ label: 'Quest-Kapitel', href: '#wiki/kapitel' }, { label: c.title }),
    el('article', { class: 'card wiki-article' }, [
      el('div', { class: 'item-head' }, [smallIcon(c.icon), el('h1', {}, c.title), el('span', { class: 'muted' }, `${c.quests.length} Quests`)]),
      el('div', { class: 'quest-list' }, c.quests.map((q) => el('section', { class: `quest ${String(q.id) === questId ? 'target' : ''}`, id: `quest-${q.id}` }, [
        el('h3', {}, [smallIcon(q.icon), q.title]),
        q.subtitle ? el('p', { class: 'quest-sub' }, q.subtitle) : null,
        ...(q.desc || []).map((line) => el('p', {}, line)),
        q.tasks?.length ? el('div', { class: 'quest-block' }, [el('strong', {}, 'Aufgaben'), el('ul', {}, q.tasks.map((t) => el('li', {}, t)))]) : null,
        q.rewards?.length ? el('div', { class: 'quest-block' }, [el('strong', {}, 'Belohnungen'), el('ul', {}, q.rewards.map((t) => el('li', {}, t)))]) : null,
        q.items?.length ? el('div', { class: 'quest-items' }, q.items.filter((x) => MP.items[x]).map((x) => itemSlot(x, { onclick: () => { location.hash = `#wiki/item/${encodeURIComponent(x)}`; } }))) : null,
      ]))),
    ]),
  ];
  if (questId) requestAnimationFrame(() => document.getElementById(`quest-${questId}`)?.scrollIntoView({ block: 'start' }));
  return node;
}

function pageSearch(q) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = search(q);
  const types = ['Artikel', 'Mod', 'Quest-Kapitel', 'Quest', 'Item'];
  const counts = Object.fromEntries(types.map((t) => [t, hits.filter((h) => h.type === t).length]));
  const filter = Wiki.typeFilter && counts[Wiki.typeFilter] ? Wiki.typeFilter : '';
  const shown = hits.filter((h) => !filter || h.type === filter).slice(0, 80);
  return [
    crumbs({ label: `Suche: „${q}“` }),
    el('div', { class: 'section-head' }, [
      el('h2', {}, `${n(hits.length)} Treffer`),
      el('div', { class: 'chips' }, [
        el('button', { class: `chip ${!filter ? 'active' : ''}`, onclick: () => { Wiki.typeFilter = ''; renderWiki(); } }, 'Alle'),
        ...types.filter((t) => counts[t]).map((t) => el('button', { class: `chip ${filter === t ? 'active' : ''}`, onclick: () => { Wiki.typeFilter = t; renderWiki(); } }, `${t} (${n(counts[t])})`)),
      ]),
    ]),
    shown.length ? el('div', { class: 'search-hits' }, shown.map((d) => el('a', { class: 'card hit', href: d.href }, [
      d.icon && MP.items[d.icon] ? smallIcon(d.icon) : el('span', { class: 'hit-type' }, d.type.slice(0, 1)),
      el('div', {}, [el('div', { class: 'hit-title' }, [el('strong', {}, snippet({ text: d.title, lx: d.lt }, terms)), el('span', { class: 'muted small' }, ` · ${d.type}`)]), el('div', { class: 'muted small hit-text' }, snippet(d, terms))]),
    ]))) : el('p', { class: 'empty' }, 'Nichts gefunden. Probier andere oder weniger Wörter.'),
  ];
}

const pageMissing = () => [crumbs({ label: 'Nicht gefunden' }), el('p', { class: 'empty' }, 'Diese Seite gibt es nicht (mehr).')];

// ---------- Reiter rendern ----------
async function renderWiki() {
  const root = $('#wiki');
  const parts = location.hash.slice(1).split('/').slice(1).map(decodeURIComponent);
  if (!MP.meta) fill(root, el('p', { class: 'empty' }, 'Lade Wiki …'));
  try {
    await MP.load();
    if (!Wiki.quests) Wiki.quests = await fetch(MP.base + 'quests.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : { chapters: [] })).catch(() => ({ chapters: [] }));
    if (!Wiki.index) buildIndex();
  } catch {
    fill(root, el('p', { class: 'empty' }, 'Die Wiki-Daten werden gerade erzeugt – bitte später nochmal vorbeischauen.'));
    return;
  }
  // Suchfeld bleibt stehen, nur der Inhalt darunter wechselt
  if (!root.querySelector('.wiki-search')) {
    const input = el('input', { type: 'search', placeholder: 'Wiki durchsuchen … (Artikel, Mods, Items, Quest-Texte)', autocomplete: 'off', 'aria-label': 'Wiki durchsuchen' });
    let timer;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const q = input.value.trim();
        Wiki.typeFilter = '';
        const target = q ? `#wiki/suche/${encodeURIComponent(q)}` : '#wiki';
        if (location.hash !== target) history.replaceState(null, '', target);
        renderWiki();
      }, 200);
    });
    fill(root, [el('label', { class: 'card wiki-search' }, input), el('div', { class: 'wiki-body' })]);
  }
  const input = root.querySelector('.wiki-search input');
  const [kind, a, b] = parts;
  // Suchfeld folgt der Adresse – nur während des Tippens nicht überschreiben
  if (kind !== 'suche') input.value = '';
  else if (document.activeElement !== input) input.value = a || '';
  const page = kind === 'a' ? pageArticle(a)
    : kind === 'mods' ? pageMods()
    : kind === 'mod' ? pageMod(a)
    : kind === 'item' ? pageItem(a)
    : kind === 'kapitel' ? (a ? pageChapter(a, b) : pageChapters())
    : kind === 'suche' && a ? pageSearch(a)
    : pageHome();
  fill(root.querySelector('.wiki-body'), page);
}
