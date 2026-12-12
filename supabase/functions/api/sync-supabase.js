import { get, list } from './_store.js';
import { timingSafeEqual } from 'node:crypto';
import { sbEnabled, syncHourlyDoc, saveDailyReport, bangkokNow } from './_supabase.js';

// Copy Blob history (usage/<date>.json + latest reports/<date>-mac-*.json) into Supabase.
//   Daily (Vercel Cron, 18:30 Bangkok): GET /api/sync-supabase  (Authorization: Bearer <CRON_SECRET>, sent by Vercel) -> today + yesterday
//   Manual backfill: POST /api/sync-supabase?from=2026-12-01&to=2026-12-07  (Authorization: Bearer <FORTIGATE_INGEST_TOKEN>)
//   Max 7 days per call to stay inside the 30 s function limit - call repeatedly for longer ranges.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 7;

function send(res, status, payload) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  return res.status(status).end(JSON.stringify(payload));
}
function isAuthorized(req, envName = 'FORTIGATE_INGEST_TOKEN') {
  const expected = process.env[envName] || '';
  const auth = String(req.headers.authorization || '');
  const supplied = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!expected || !supplied) return false;
  const a = Buffer.from(expected, 'utf8'); const b = Buffer.from(supplied, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}
async function readJson(pathname) {
  const blob = await get(pathname, { access: 'private' });
  return blob ? JSON.parse(await new Response(blob.stream).text()) : null;
}

export default async function handler(req, res) {
  if (req.method === 'GET' && req.query?.health === '1') return send(res, 200, { ok: true, route: 'sync-supabase', supabaseConfigured: sbEnabled(), cronConfigured: Boolean(process.env.CRON_SECRET) });
  let from; let to;
  if (req.method === 'GET') {
    if (!isAuthorized(req, 'CRON_SECRET')) return send(res, 401, { error: 'Unauthorized' });
    const today = bangkokNow().date;
    from = new Date(Date.parse(`${today}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
    to = today;
  } else if (req.method === 'POST') {
    if (!isAuthorized(req)) return send(res, 401, { error: 'Unauthorized' });
    from = String(req.query?.from || ''); to = String(req.query?.to || from);
  } else { res.setHeader('Allow', 'GET, POST'); return send(res, 405, { error: 'Method not allowed' }); }
  if (!sbEnabled()) return send(res, 503, { error: 'Supabase not configured' });

  if (!DATE_RE.test(from) || !DATE_RE.test(to) || to < from) return send(res, 400, { error: 'from / to must be YYYY-MM-DD' });
  const dates = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86400000) dates.push(new Date(t).toISOString().slice(0, 10));
  if (dates.length > MAX_DAYS) return send(res, 400, { error: `max ${MAX_DAYS} days per call` });

  const results = [];
  for (const date of dates) {
    const r = { date };
    try {
      const doc = await readJson(`usage/${date}.json`).catch(() => null);
      r.usage = doc ? await syncHourlyDoc(doc, 'all') : 'not found';
      const { blobs } = await list({ prefix: `reports/${date}-mac-`, limit: 100 });
      const latest = (blobs || []).sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt))[0];
      r.report = latest ? await saveDailyReport(await readJson(latest.pathname)) : 'not found';
    } catch (error) { r.error = String((error && error.message) || error).slice(0, 200); }
    results.push(r);
  }
  return send(res, 200, { ok: true, results });
}
