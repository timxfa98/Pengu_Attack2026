# Update-Button einrichten (Cloudflare Worker)

Der Button „Aktualisieren“ auf der Übersicht startet über einen kleinen Vermittler bei Cloudflare den
Workflow „Sync & Deploy“. Nur der Vermittler kennt das GitHub-Token, die Webseite selbst nicht.
Er erzwingt außerdem den Cooldown von 2 Minuten nach dem letzten Sync (`COOLDOWN_MS` oben in `worker.js`).

Einmalig, etwa 10 Minuten. Das Token erstellst nur du und gibst es nirgendwo weiter, auch nicht im Chat.

## 1. GitHub-Token erstellen (darf nur Workflows starten)
1. GitHub → Profilbild oben rechts → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**
2. Name: `penguattack-update-button`, Ablauf: so lang wie möglich (z. B. 1 Jahr)
3. **Repository access:** „Only select repositories“ → `Pengu_Attack2026`
4. **Permissions → Repository permissions → Actions:** „Read and write“. Alles andere bleibt auf „No access“.
5. **Generate token** und den Wert kopieren (wird nur einmal angezeigt).

## 2. Cloudflare-Konto anlegen
1. https://dash.cloudflare.com/sign-up → kostenloses Konto, E-Mail bestätigen.
2. Eine eigene Domain brauchst du nicht.

## 3. Worker anlegen
1. Im Cloudflare-Dashboard links **Workers & Pages** (bzw. „Compute (Workers)“) → **Create** → **Create Worker** („Hello World“-Vorlage).
2. Name: `penguattack-sync` → **Deploy**.
   Beim ersten Worker fragt Cloudflare nach einer eigenen Subdomain (z. B. `deinname`). Die Adresse wird dann
   `https://penguattack-sync.deinname.workers.dev`.
3. **Edit code** → den gesamten Inhalt löschen und durch den Inhalt von `cloudflare/worker.js` aus diesem
   Repository ersetzen → **Deploy**.

## 4. Token im Worker hinterlegen
1. Im Worker: **Settings → Variables and Secrets → Add**
2. Type: **Secret**, Name: `GITHUB_TOKEN`, Value: das Token aus Schritt 1 → **Deploy** bzw. **Save**.

## 5. Optional: zuverlässiger Zeitplan
GitHubs eigener Zeitplan lässt viele Läufe aus. Der Worker kann das übernehmen:
1. Im Worker: **Settings → Trigger Events** (bzw. „Triggers“) → **Add → Cron Trigger**
2. Ausdruck: `*/20 * * * *` (alle 20 Minuten) → speichern.

Läuft gerade ein Sync oder ist der letzte jünger als der Cooldown, überspringt der Worker den Termin.
Damit ist cron-job.org nicht mehr nötig.

## 6. Testen
Im Browser `https://penguattack-sync.deinname.workers.dev/status` öffnen. Erwartet wird etwas wie
`{"running":false,"startedAt":null,"finishedAt":…,"cooldownUntil":…,"now":…}`.

- `GitHub antwortet mit 401`: Token falsch eingetragen oder abgelaufen
- `GitHub antwortet mit 403` oder `404`: Token hat keinen Zugriff auf das Repository oder kein Recht „Actions“

## 7. Adresse eintragen
Die Worker-Adresse (sie ist nicht geheim) in `config.json` bei `"syncEndpoint"` eintragen und pushen.
Nach dem nächsten Sync erscheint der Button auf der Übersicht. Ohne eingetragene Adresse bleibt er unsichtbar.

## Nachverfolgen
- **Verlaufsseite:** `https://penguattack-sync.timfalchi.workers.dev/` zeigt die letzten 25 Syncs mit Auslöser
  (Button, Zeitplan, Code-Update, Modpack-Daten), Start, Ende, Dauer und Ergebnis. Laufende Syncs zählen live mit.
- **Cloudflare → Worker → Observability:** Mitschrift des Workers, z. B. „▶ Sync gestartet – Auslöser: Button“
  oder „⏭ Zeitplan übersprungen – Cooldown bis 13:26:37“.
- **Cloudflare → Worker → Settings → Trigger Events → View events:** die letzten 100 Zeitplan-Aufrufe (Uhrzeit in UTC).
- **GitHub → Actions:** jeder Lauf, bei Start über den Worker mit Auslöser im Namen, z. B. „Sync & Deploy · Button“.

## Worker-Code aktualisieren
Wenn sich `cloudflare/worker.js` ändert: Cloudflare → Worker → **Edit code** → alles ersetzen → **Deploy**.
Token und Zeitplan bleiben dabei erhalten.

## Wenn das Token abläuft
Neues Token wie in Schritt 1 erstellen und in Schritt 4 den Wert von `GITHUB_TOKEN` ersetzen.
Bis dahin zeigt der Button „Update nicht erreichbar“.
