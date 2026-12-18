# PenguAttack 2026 – Minecraft-Statistik-Dashboard

Zeigt die Statistiken des PenguAttack-2026-Minecraft-Servers an:

- **Übersicht** – Gesamtstatistiken aller Spieler, Hall of Fame (wer führt in welcher Disziplin),
  Spielzeit-Anteile, Strecke nach Fortbewegungsart, meist abgebaute/platzierte Blöcke, Mobs und Todesursachen
- **Ranglisten** – eine Rangliste für jede der 35 Kategorien, filterbar nach Bereich
- **Spieler** – Suche/Filter nach Spielernamen, Profil mit allen Werten, Platzierung pro Kategorie,
  Titeln aus der Hall of Fame, Platz-1-Abzeichen und 30 eigenen Erfolgen (Bronze bis Diamant)
- **Live-Feed** – was zuletzt passiert ist: Fortschritte, Quests, Tode, besiegte Bosse, Diamantenfunde,
  Spielzeit-Meilensteine, freigeschaltete Erfolge und eroberte Titel
- **Modpack** – Teams, Quest-Fortschritt pro Kapitel, beanspruchte Chunks (FTB Quests/Teams/Chunks)

Fährt man mit der Maus über einen Titel, ein Abzeichen, einen Erfolg, einen Fortschritt oder eine
Quest, erklärt ein Tooltip, was dahintersteckt. Bei Quests zeigt er Beschreibung, Aufgaben und
Belohnungen. Auf dem Handy reicht Antippen.

Die Spielernamen sind die echten Minecraft-Namen. Sie stammen aus `usercache.json`,
`whitelist.json` und `ops.json` des Servers. Fehlt dort ein Name, wird er bei Mojang nachgeschlagen.

## So funktioniert es

```
G-Portal-Server ──FTP──▶ scripts/sync.js ──▶ public/data/stats.json ──▶ Dashboard (public/)
```

Minecraft speichert pro Spieler `world/stats/<uuid>.json` und `world/advancements/<uuid>.json`.
Bei G-Portal kommt man daran nur per FTP. Deshalb holt `scripts/sync.js` die Dateien regelmäßig ab,
rechnet alles zusammen und schreibt eine `stats.json`, die das Dashboard anzeigt. Auf dem
G-Portal-Server selbst wird nichts installiert.

**Hinweise zu den Daten**
- Minecraft schreibt die Statistiken nur beim Autosave (ca. alle 5 Minuten) und beim Ausloggen.
- Eine echte Statistik „Blöcke platziert“ gibt es in Minecraft nicht. Verwendet wird „Item benutzt“,
  gefiltert auf Blöcke. Das ist sehr nah dran, aber nicht 100 % exakt.
- Tode, Bosse, Funde usw. zählt Minecraft nur, ohne Uhrzeit. Darum vergleicht jeder Abruf die Zahlen
  mit dem zuletzt veröffentlichten Stand und macht daraus Ereignisse. Die Uhrzeit stimmt deshalb nur
  ungefähr (zwischen zwei Abrufen). Der Verlauf der letzten 60 Tage steckt in `stats.json` (`history`).
- Blöcke, Mobs und Fortschritte tragen deutsche Namen (Minecraft-Sprachdatei de_de). Die Quest-Texte
  bleiben englisch, weil das Modpack keine deutschen mitliefert.
- Item- und Blockbilder kommen aus den originalen Minecraft-Texturen (über das jsDelivr-CDN).
  Die Spielerköpfe liefert mc-heads.net.

## Welche Daten von G-Portal gebraucht werden

Alles steht im G-Portal-Webinterface beim Server unter **FTP-Zugang**:

| Wert | Wo in `.env` / GitHub-Secrets |
|---|---|
| FTP-Adresse (Host/IP) | `FTP_HOST` |
| FTP-Port | `FTP_PORT` |
| FTP-Benutzername | `FTP_USER` |
| FTP-Passwort | `FTP_PASSWORD` |

Außerdem in `config.json`:
- `worldName`: Ersatz-Name des Weltordners. Normalerweise liest der Sync ihn selbst aus `level-name` in der `server.properties`; dieser Wert gilt nur, wenn dort keiner steht
- `titles`: eigene Titel für einzelne Spieler. Schlüssel ist der Spielername oder die Spieler-ID, Wert eine Liste aus `title`, `desc` (Text beim Drüberfahren), `color` und `icon`. Der Titel erscheint, sobald der Spieler auf dem Server war
- `remoteDir`: Ordner, in dem die Serverdateien liegen, wenn man sich per FTP verbindet (meist `/`)

## Crafting und Wiki

```
Mod-Jars (FTP) + Minecraft-Client ──▶ scripts/extract.js ──▶ Branch „modpack-data“ ──▶ public/data/modpack/
```

Rezepte, Item-Namen, Texturen, Mod-Infos und Quests stehen in den Mod-Jars auf dem Server. Der Workflow
**Modpack-Daten** (`.github/workflows/modpack.yml`) lädt sie einmal täglich per FTP (beim nächsten Lauf nur
geänderte Jars), dazu den offiziellen Minecraft-Client der Server-Version für die Vanilla-Rezepte. Das
Ergebnis landet als einzelner Commit im Branch `modpack-data` und wird beim Deployment nach
`public/data/modpack/` kopiert. Manuell starten: Actions → Modpack-Daten → Run workflow.

- **Crafting:** alle Items mit Werkbank-Rezept, Suche nach Name, ID oder `@mod`, Rezept in einer Werkbank
  wie im Spiel. Tag-Zutaten wechseln im Sekundentakt.
- **Wiki:** Artikel (nur zu Mods, die wirklich installiert sind), eine Seite pro Mod, Item und Quest-Kapitel
  sowie Seiten zu den Dashboard-Erfolgen, -Titeln und -Meilensteinen. Die Volltextsuche durchsucht alles,
  auch Quest-Beschreibungen.
- **Grenzen:** Rezepte, die das Modpack per KubeJS-*Skript* ändert, sind nicht zu sehen (KubeJS-*Daten*
  unter `kubejs/data` schon). Blöcke mit Sondermodellen (Truhen, Betten …) zeigen nur eine Textur.

Lokal ohne Zugangsdaten: `node scripts/extract.js --vanilla` erzeugt die Daten nur für Vanilla-Minecraft
(plus Beispiel-Quests) und kopiert sie direkt nach `public/data/modpack/`.

## Lokal ausprobieren

Node.js 22 oder neuer muss installiert sein.

```bash
npm install
npm run demo
```

Danach http://localhost:8080 öffnen. Angezeigt werden dann Beispieldaten.

Mit echten Daten: `.env.example` nach `.env` kopieren, die FTP-Daten eintragen und `npm start` ausführen.

## Im Internet veröffentlichen (kostenlos über GitHub Pages)

1. Neues Repository auf GitHub anlegen und dieses Projekt hochladen (die `.env` wird durch `.gitignore` nicht mit hochgeladen).
2. Im Repository: **Settings → Secrets and variables → Actions** und dort als *Repository secrets* anlegen:
   `FTP_HOST`, `FTP_PORT`, `FTP_USER`, `FTP_PASSWORD` und optional `FTP_SECURE` (`true`/`false`).
3. **Settings → Pages → Source: GitHub Actions** auswählen.
4. Unter **Actions → Sync & Deploy → Run workflow** einmal manuell starten.

Danach ist das Dashboard unter `https://<dein-name>.github.io/<repo>/` erreichbar und wird
automatisch etwa alle 20 Minuten aktualisiert. Hinweis: GitHub führt geplante Workflows manchmal
mit einigen Minuten Verspätung aus.

**Alternative:** Wer schnellere Updates will, kann `npm start` auf einem eigenen kleinen Server
(VPS, Raspberry Pi mit Portfreigabe, …) laufen lassen. Dann wird alle 5 Minuten synchronisiert
(`syncSeconds` in `config.json`).

## Projektstruktur

| Pfad | Inhalt |
|---|---|
| `lib/stats.js` | Liest Statistiken und Fortschritte, definiert alle Kategorien und rechnet sie zusammen |
| `lib/modpack.js` | Liest FTB-Quests, -Teams und -Chunks (JSON5) inklusive Quest-Texten |
| `lib/history.js` | Vergleicht mit dem letzten Stand und erzeugt Feed-Ereignisse (Tode, Bosse, Erfolge …) |
| `public/shared.js` | Titel und Erfolge – genutzt vom Dashboard und vom Sync |
| `lib/demo.js` | Beispieldaten im echten Minecraft-Format |
| `scripts/sync.js` | FTP-Download, Namensauflösung und Erzeugen von `public/data/stats.json` |
| `scripts/extract.js` | Liest Mod-Jars, Minecraft-Client und Quests für Crafting und Wiki aus |
| `lib/collector.js` | Rezepte, Tags, Namen, Modelle und Texturen sammeln und kompakt aufbereiten |
| `lib/archive.js` | Kleiner ZIP/JAR- und TAR-Leser ohne Abhängigkeiten |
| `public/crafting.js`, `public/wiki.js` | Reiter Crafting und Wiki |
| `server.js` | Optionaler Webserver mit regelmäßigem Sync |
| `public/` | Das Dashboard (HTML/CSS/JS) |
| `.github/workflows/deploy.yml` | Automatischer Sync und Veröffentlichung über GitHub Pages |
| `.github/workflows/modpack.yml` | Tägliches Auslesen der Mod-Jars in den Branch `modpack-data` |
