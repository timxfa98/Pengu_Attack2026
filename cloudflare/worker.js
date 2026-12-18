// Vermittler für den Update-Button von PenguAttack 2026 – läuft als Cloudflare Worker (kostenlos).
//
// Die Webseite selbst darf kein GitHub-Token enthalten (jeder könnte es auslesen). Deshalb fragt der
// Button hier an. Nur dieser Worker kennt das Token, startet den Workflow „Sync & Deploy“, meldet den
// Status und erzwingt den Cooldown – auch für alle, die den Button umgehen.
//
//   GET  /        → Verlaufsseite: die letzten Syncs mit Auslöser, Start, Ende, Dauer und Ergebnis
//   GET  /status  → { running, startedAt, finishedAt, cooldownUntil, cooldownMs, now }
//   POST /sync    → startet den Sync (202), sonst 409 (läuft schon) oder 429 (Cooldown)
//
// Optional als Zeitplan („Cron Trigger“ im Worker, z. B. alle 20 Minuten): zuverlässiger als GitHubs
// eigener Zeitplan. Er überspringt, wenn gerade ein Sync läuft oder der letzte jünger als der Cooldown ist.
// Was der Worker tut, steht im Cloudflare-Dashboard beim Worker unter „Observability“.
//
// Einstellungen im Worker (Settings → Variables and Secrets):
//   GITHUB_TOKEN  (Typ „Secret“) – Fine-grained Token, nur für dieses Repository, Recht „Actions: Read and write“

const REPO = 'timxfa98/Pengu_Attack2026';
const WORKFLOW = 'deploy.yml';
const DASHBOARD = 'https://timxfa98.github.io/Pengu_Attack2026/';
const COOLDOWN_MS = 2 * 60 * 1000; // 2 Minuten nach dem letzten Sync (der Button zeigt die Dauer von hier an)
const ORIGINS = ['https://timxfa98.github.io', 'http://localhost:8080'];

function gh(env, path, init = {}) {
  return fetch(`https://api.github.com/repos/${REPO}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'penguattack-sync',
      ...(init.headers || {}),
    },
  });
}

// Uhrzeit für die Mitschrift (Cloudflare rechnet sonst in UTC)
function uhr(ts) {
  try { return new Date(ts).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
  catch { return new Date(ts).toISOString().slice(11, 19) + ' UTC'; }
}

async function readRuns(env, count = 10) {
  const res = await gh(env, `/actions/workflows/${WORKFLOW}/runs?per_page=${count}`);
  if (!res.ok) throw new Error(`GitHub antwortet mit ${res.status}`);
  return (await res.json()).workflow_runs || [];
}

// Zustand aus den letzten Läufen des Workflows ablesen
async function readStatus(env) {
  const runs = await readRuns(env);
  const active = runs.find((r) => r.status !== 'completed');
  const done = runs.find((r) => r.status === 'completed' && r.conclusion !== 'cancelled');
  const finishedAt = done ? Date.parse(done.updated_at) : 0;
  return {
    running: Boolean(active),
    startedAt: active ? Date.parse(active.run_started_at || active.created_at) : null,
    finishedAt,
    cooldownUntil: active ? null : finishedAt + COOLDOWN_MS,
    cooldownMs: COOLDOWN_MS,
    now: Date.now(),
  };
}

// Kurz im Speicher behalten, damit viele Besucher GitHub nicht mit Anfragen überhäufen
let memo = null; // { at, s }
let lastDispatch = 0; // GitHub zeigt einen gerade gestarteten Lauf erst nach ein paar Sekunden an
async function status(env, fresh = false) {
  if (!fresh && memo && Date.now() - memo.at < 5000) return { ...memo.s, now: Date.now() };
  const s = await readStatus(env);
  if (!s.running && lastDispatch > s.finishedAt && Date.now() - lastDispatch < 120000) {
    Object.assign(s, { running: true, startedAt: lastDispatch, cooldownUntil: null });
  }
  memo = { at: Date.now(), s };
  return s;
}

// Sync starten; der Auslöser erscheint bei GitHub im Namen des Laufs
async function dispatch(env, source) {
  const send = (body) => gh(env, `/actions/workflows/${WORKFLOW}/dispatches`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let res = await send({ ref: 'main', inputs: { source } });
  // Ältere Workflow-Datei ohne Eingabe „source“: ohne Auslöser erneut versuchen
  if (res.status === 422) res = await send({ ref: 'main' });
  if (res.status !== 204) throw new Error(`GitHub antwortet mit ${res.status}`);
  lastDispatch = Date.now();
  memo = null;
  console.log(`▶ Sync gestartet – Auslöser: ${source}`);
}

function skipReason(s) {
  if (s.running) return `Sync läuft bereits (seit ${uhr(s.startedAt)})`;
  if (s.cooldownUntil > Date.now()) return `Cooldown bis ${uhr(s.cooldownUntil)}`;
  return '';
}

async function startSync(env) {
  const s = await status(env, true); // hier immer frisch, nicht aus dem Zwischenspeicher
  const skip = skipReason(s);
  if (skip) {
    console.log(`⏭ Button abgelehnt – ${skip}`);
    return [s.running ? 409 : 429, { ...s, error: s.running ? 'Sync läuft bereits' : 'Cooldown' }];
  }
  await dispatch(env, 'Button');
  return [202, { ...s, running: true, startedAt: Date.now(), cooldownUntil: null }];
}

// ---------- Verlaufsseite ----------
function sourceOf(r) {
  if (r.event === 'schedule') return 'GitHub-Zeitplan';
  if (r.event === 'push') return 'Code-Update';
  if (r.event === 'workflow_dispatch') {
    const m = /·\s*(.+)$/.exec(r.display_title || '');
    if (m) return m[1];
    return r.triggering_actor?.login === 'github-actions[bot]' ? 'Modpack-Daten' : 'Button oder Zeitplan';
  }
  return r.event;
}

async function historyPage(env) {
  const runs = (await readRuns(env, 25)).map((r) => ({
    source: sourceOf(r),
    start: Date.parse(r.run_started_at || r.created_at),
    end: r.status === 'completed' ? Date.parse(r.updated_at) : null,
    result: r.status === 'completed' ? r.conclusion : 'running',
    url: r.html_url,
  }));
  const s = await status(env);
  const payload = JSON.stringify({ runs, status: s, cooldownMs: COOLDOWN_MS }).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>PenguAttack 2026 – Sync-Verlauf</title>
<style>
  :root { color-scheme: dark; --bg: #0e1014; --panel: #161a20; --line: #262c35; --text: #eef0f3; --muted: #8e96a3; --ok: #7cc94f; --bad: #ff5a5f; --run: #4fd8e0; --warn: #f5c542; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--text); font: 15px/1.5 system-ui, sans-serif; padding: 28px 16px; }
  main { max-width: 860px; margin: 0 auto; }
  h1 { font-size: 24px; margin: 0 0 4px; }
  .sub { color: var(--muted); margin: 0 0 20px; }
  .sub a, td a { color: var(--muted); }
  .now { background: var(--panel); border: 1px solid var(--line); padding: 14px 16px; margin-bottom: 20px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--ok); flex: none; }
  .now.running .dot { background: var(--run); animation: pulse 1s ease-in-out infinite alternate; }
  .now.cooldown .dot { background: var(--warn); }
  @keyframes pulse { to { opacity: .3; } }
  table { width: 100%; border-collapse: collapse; background: var(--panel); border: 1px solid var(--line); }
  th, td { text-align: left; padding: 9px 12px; border-bottom: 1px solid var(--line); white-space: nowrap; }
  th { color: var(--muted); font-weight: 600; font-size: 13px; }
  td.num { font-variant-numeric: tabular-nums; }
  tr.running td { background: rgba(79, 216, 224, .07); }
  .r-success { color: var(--ok); } .r-failure { color: var(--bad); } .r-cancelled { color: var(--muted); } .r-running { color: var(--run); }
  .wrap { overflow-x: auto; }
  .note { color: var(--muted); font-size: 13px; margin-top: 14px; }
  @media (max-width: 640px) { body { padding: 18px 8px; } th, td { padding: 7px 6px; font-size: 13px; } }
</style></head>
<body><main>
  <h1>Sync-Verlauf</h1>
  <p class="sub">PenguAttack 2026 · <a href="${DASHBOARD}">zum Dashboard</a> · <a href="https://github.com/${REPO}/actions/workflows/${WORKFLOW}">alle Läufe bei GitHub</a></p>
  <div id="now" class="now"><span class="dot"></span><span id="now-text"></span></div>
  <div class="wrap"><table>
    <thead><tr><th>Auslöser</th><th>Gestartet</th><th>Fertig</th><th>Dauer</th><th>Ergebnis</th><th></th></tr></thead>
    <tbody id="rows"></tbody>
  </table></div>
  <p class="note">Zeiten in deiner Ortszeit. Die Seite aktualisiert sich von selbst. „Abgebrochen“ heißt: Ein neuerer Lauf hat diesen ersetzt, die Daten kamen trotzdem an.</p>
</main>
<script>
  const D = ${payload};
  const skew = D.status.now - Date.now();
  const now = () => Date.now() + skew;
  const day = (t) => new Date(t).toDateString() === new Date().toDateString()
    ? '' : new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ' ';
  const time = (t) => t ? day(t) + new Date(t).toLocaleTimeString('de-DE') : '–';
  const dur = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' min'; };
  const RESULT = { success: '✔ Erfolgreich', failure: '✘ Fehlgeschlagen', cancelled: '⊘ Abgebrochen', running: '⟳ läuft …', timed_out: '✘ Zeitüberschreitung' };
  const td = (text, cls) => { const c = document.createElement('td'); c.textContent = text; if (cls) c.className = cls; return c; };
  function render() {
    const rows = document.getElementById('rows');
    rows.replaceChildren(...D.runs.map((r) => {
      const tr = document.createElement('tr');
      if (r.result === 'running') tr.className = 'running';
      const link = document.createElement('a');
      link.href = r.url; link.textContent = 'Protokoll'; link.target = '_blank'; link.rel = 'noopener';
      const last = document.createElement('td'); last.append(link);
      tr.append(td(r.source), td(time(r.start), 'num'), td(r.end ? time(r.end) : '–', 'num'),
        td(dur((r.end || now()) - r.start), 'num'), td(RESULT[r.result] || r.result, 'r-' + r.result), last);
      return tr;
    }));
    const s = D.status, box = document.getElementById('now');
    box.className = 'now' + (s.running ? ' running' : s.cooldownUntil > now() ? ' cooldown' : '');
    document.getElementById('now-text').textContent = s.running
      ? 'Sync läuft gerade' + (s.startedAt ? ' – seit ' + dur(now() - s.startedAt) : '')
      : s.cooldownUntil > now()
        ? 'Letzter Sync fertig um ' + time(s.finishedAt) + ' · Button wieder frei um ' + time(s.cooldownUntil)
        : 'Bereit · letzter Sync fertig um ' + time(s.finishedAt);
  }
  render();
  setInterval(render, 1000);
  setTimeout(() => location.reload(), D.status.running ? 10000 : 60000);
</script>
</body></html>`;
}

const json = (code, body, headers) => new Response(JSON.stringify(body), {
  status: code,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
});

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const cors = {
      'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      Vary: 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const { pathname } = new URL(req.url);
    try {
      if ((pathname === '/' || pathname === '/verlauf') && req.method === 'GET') {
        return new Response(await historyPage(env), {
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
        });
      }
      if (pathname === '/status' && req.method === 'GET') return json(200, await status(env), cors);
      if (pathname === '/sync' && req.method === 'POST') {
        if (!ORIGINS.includes(origin)) return json(403, { error: 'Nur von der Dashboard-Seite aus erlaubt' }, cors);
        const [code, body] = await startSync(env);
        return json(code, body, cors);
      }
      return json(404, { error: 'Unbekannte Adresse' }, cors);
    } catch (e) {
      console.error(`✘ Fehler: ${e.message || e}`);
      return json(502, { error: String(e.message || e) }, cors);
    }
  },

  // Zeitplan (optional): regelmäßiger Sync, unabhängig von GitHubs unzuverlässigem eigenen Zeitplan
  async scheduled(event, env) {
    try {
      const s = await status(env, true);
      const skip = skipReason(s);
      if (skip) console.log(`⏭ Zeitplan übersprungen – ${skip}`);
      else await dispatch(env, 'Zeitplan (Cloudflare)');
    } catch (e) {
      console.error(`✘ Zeitplan fehlgeschlagen: ${e.message || e}`);
      throw e;
    }
  },
};
