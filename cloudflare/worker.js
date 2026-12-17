// Vermittler für den Update-Button von PenguAttack 2026 – läuft als Cloudflare Worker (kostenlos).
//
// Die Webseite selbst darf kein GitHub-Token enthalten (jeder könnte es auslesen). Deshalb fragt der
// Button hier an. Nur dieser Worker kennt das Token, startet den Workflow „Sync & Deploy“, meldet den
// Status und erzwingt den Cooldown – auch für alle, die den Button umgehen.
//
//   GET  /status  → { running, startedAt, finishedAt, cooldownUntil, now }
//   POST /sync    → startet den Sync (202), sonst 409 (läuft schon) oder 429 (Cooldown)
//
// Optional als Zeitplan („Cron Trigger“ im Worker, z. B. alle 20 Minuten): zuverlässiger als GitHubs
// eigener Zeitplan. Er überspringt, wenn gerade ein Sync läuft oder der letzte jünger als der Cooldown ist.
//
// Einstellungen im Worker (Settings → Variables and Secrets):
//   GITHUB_TOKEN  (Typ „Secret“) – Fine-grained Token, nur für dieses Repository, Recht „Actions: Read and write“

const REPO = 'timxfa98/Pengu_Attack2026';
const WORKFLOW = 'deploy.yml';
const COOLDOWN_MS = 10 * 60 * 1000; // 10 Minuten nach dem letzten Sync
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

// Zustand aus den letzten Läufen des Workflows ablesen
async function readStatus(env) {
  const res = await gh(env, `/actions/workflows/${WORKFLOW}/runs?per_page=10`);
  if (!res.ok) throw new Error(`GitHub antwortet mit ${res.status}`);
  const runs = (await res.json()).workflow_runs || [];
  const active = runs.find((r) => r.status !== 'completed');
  const done = runs.find((r) => r.status === 'completed' && r.conclusion !== 'cancelled');
  const finishedAt = done ? Date.parse(done.updated_at) : 0;
  return {
    running: Boolean(active),
    startedAt: active ? Date.parse(active.run_started_at || active.created_at) : null,
    finishedAt,
    cooldownUntil: active ? null : finishedAt + COOLDOWN_MS,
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

async function dispatch(env) {
  const res = await gh(env, `/actions/workflows/${WORKFLOW}/dispatches`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: 'main' }),
  });
  if (res.status !== 204) throw new Error(`GitHub antwortet mit ${res.status}`);
  lastDispatch = Date.now();
  memo = null;
}

async function startSync(env) {
  const s = await status(env, true); // hier immer frisch, nicht aus dem Zwischenspeicher
  if (s.running) return [409, { ...s, error: 'Sync läuft bereits' }];
  if (s.cooldownUntil > Date.now()) return [429, { ...s, error: 'Cooldown' }];
  await dispatch(env);
  return [202, { ...s, running: true, startedAt: Date.now(), cooldownUntil: null }];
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
      if (pathname === '/status' && req.method === 'GET') return json(200, await status(env), cors);
      if (pathname === '/sync' && req.method === 'POST') {
        if (!ORIGINS.includes(origin)) return json(403, { error: 'Nur von der Dashboard-Seite aus erlaubt' }, cors);
        const [code, body] = await startSync(env);
        return json(code, body, cors);
      }
      return json(404, { error: 'Unbekannte Adresse' }, cors);
    } catch (e) {
      return json(502, { error: String(e.message || e) }, cors);
    }
  },

  // Zeitplan (optional): regelmäßiger Sync, unabhängig von GitHubs unzuverlässigem eigenen Zeitplan
  async scheduled(event, env) {
    const s = await status(env, true);
    if (!s.running && s.cooldownUntil <= Date.now()) await dispatch(env);
  },
};
