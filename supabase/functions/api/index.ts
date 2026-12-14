// RSM Network dashboard API on Supabase Edge Functions (replaces the Vercel /api/* routes)
//   URL: https://<project>.supabase.co/functions/v1/api/<route>
//   POST from the Agent / Apps Script: Authorization: Bearer <FORTIGATE_INGEST_TOKEN>
//   GET from the dashboard: Authorization: Bearer <dashboard token from /auth/login>
//   Secrets (Supabase > Edge Functions > Secrets): FORTIGATE_INGEST_TOKEN, DASHBOARD_PASSWORD
import './polyfill.js';
import { timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { getGzip, get, put } from './_store.js';
import { syncHourlyDoc, saveDailyReport } from './_supabase.js';
import live from './live.js';
import usage from './usage.js';
import owners from './owners.js';
import reports from './reports.js';
import history from './history.js';
import dailyReport from './daily-report.js';
import ipInfo from './ip-info.js';
import syncSupabase from './sync-supabase.js';

const HANDLERS: Record<string, any> = {
  live, usage, owners, reports, history, 'daily-report': dailyReport, 'ip-info': ipInfo, 'sync-supabase': syncSupabase,
};
const ALLOWED_ORIGINS = ['https://omakase01.github.io', 'http://localhost:8080'];
const CONFIG_DOCS: Record<string, string> = { 'known-devices': 'config/known-devices.json', 'report-roles': 'config/report-roles.json', 'owner-aliases': 'config/owner-aliases.json' };
const TOKEN_DAYS = 7;
const env = (k: string) => Deno.env.get(k) || '';
// The original handlers compare the bearer with process.env.FORTIGATE_INGEST_TOKEN. When only the SHA-256 is
// configured, give them a random per-instance value and pass it on for requests that were already verified here.
const HANDLER_TOKEN = Deno.env.get('FORTIGATE_INGEST_TOKEN') || crypto.randomUUID() + crypto.randomUUID();
if (!Deno.env.get('FORTIGATE_INGEST_TOKEN')) process.env.FORTIGATE_INGEST_TOKEN = HANDLER_TOKEN;

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, content-type, x-client-info, apikey',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
function json(req: Request, status: number, payload: unknown) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...cors(req), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store, max-age=0' },
  });
}
function same(a: string, b: string) {
  const x = Buffer.from(a, 'utf8'); const y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
}
const bearer = (req: Request) => { const h = req.headers.get('authorization') || ''; return h.startsWith('Bearer ') ? h.slice(7) : ''; };

// ---- dashboard sign-in: shared password -> signed token (HMAC-SHA256, 7 days)
async function hmac(data: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(`${signingSecret()}|${env('SUPABASE_SERVICE_ROLE_KEY')}`),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data)));
  return Buffer.from(sig).toString('base64url');
}
async function issueToken() {
  const exp = Date.now() + TOKEN_DAYS * 86400000;
  return { token: `${exp}.${await hmac(String(exp))}`, exp };
}
async function validDashboardToken(tok: string) {
  if (!signingSecret()) return false;
  const [exp, sig] = tok.split('.');
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < Date.now()) return false;
  return same(sig, await hmac(exp));
}
const sha256hex = async (v: string) => Buffer.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)))).toString('hex');
// The secret can be the token itself (FORTIGATE_INGEST_TOKEN) or only its SHA-256 (FORTIGATE_INGEST_TOKEN_SHA256)
async function isIngestAsync(req: Request) {
  const tok = bearer(req); if (!tok) return false;
  if (env('FORTIGATE_INGEST_TOKEN') && !env('FORTIGATE_INGEST_TOKEN_SHA256') && same(tok, env('FORTIGATE_INGEST_TOKEN'))) return true;
  const h = env('FORTIGATE_INGEST_TOKEN_SHA256').toLowerCase();
  return Boolean(h) && same(await sha256hex(tok), h);
}
async function passwordOk(pw: string) {
  if (env('DASHBOARD_PASSWORD')) return same(pw, env('DASHBOARD_PASSWORD'));
  const h = env('DASHBOARD_PASSWORD_SHA256').toLowerCase();
  return Boolean(h) && same(await sha256hex(pw), h);
}
const signingSecret = () => env('DASHBOARD_PASSWORD') || env('DASHBOARD_PASSWORD_SHA256');

// ---- Vercel-style req/res adapter so the original handlers run unchanged
async function runHandler(handler: any, req: Request, url: URL, ingest: boolean) {
  const headers: Record<string, string> = {};
  req.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
  headers['authorization'] = ingest ? `Bearer ${HANDLER_TOKEN}` : '';
  let body: unknown = undefined;
  if (req.method === 'POST') {
    const text = await req.text();
    headers['content-length'] = String(new TextEncoder().encode(text).length);
    if ((headers['content-type'] || '').includes('json')) { try { body = JSON.parse(text); } catch { body = text; } } else body = text;
  }
  const nodeReq = { method: req.method, headers, query: Object.fromEntries(url.searchParams), body, url: url.pathname + url.search };
  let status = 200; const outHeaders: Record<string, string> = {}; let outBody = '';
  const res: any = {
    setHeader(k: string, v: string) { outHeaders[k] = String(v); return res; },
    status(s: number) { status = s; return res; },
    end(b?: string) { outBody = b ?? ''; return res; },
    json(o: unknown) { outHeaders['Content-Type'] = 'application/json; charset=utf-8'; outBody = JSON.stringify(o); return res; },
  };
  await handler(nodeReq, res);
  return { status, headers: outHeaders, body: outBody, parsed: body };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  const url = new URL(req.url);
  // /functions/v1/api/<route>  or  /api/<route>
  const route = url.pathname.replace(/^.*?\/api\/?/, '').replace(/\/+$/, '');

  try {
    if (route === '' || route === 'health') {
      return json(req, 200, { ok: true, service: 'rsm-network-api', ingestTokenConfigured: Boolean(env('FORTIGATE_INGEST_TOKEN') || env('FORTIGATE_INGEST_TOKEN_SHA256')), dashboardPasswordConfigured: Boolean(signingSecret()) });
    }
    if (route === 'auth/login') {
      if (req.method !== 'POST') return json(req, 405, { error: 'Method not allowed' });
      const { password } = await req.json().catch(() => ({ password: '' }));
      await new Promise((r) => setTimeout(r, 600)); // slow down guessing
      if (!(await passwordOk(String(password || '')))) return json(req, 401, { error: 'รหัสผ่านไม่ถูกต้อง' });
      return json(req, 200, await issueToken());
    }

    const ingest = await isIngestAsync(req);
    const authedReader = ingest || await validDashboardToken(bearer(req));
    // อ่านข้อมูล (GET) เปิดสาธารณะตามที่ผู้ใช้ขอ (2026-12-12) — เขียน (POST) ยังต้องมี ingest token

    if (route === 'config') {
      if (req.method === 'GET') {
        const path = CONFIG_DOCS[url.searchParams.get('name') || ''];
        if (!path) return json(req, 404, { error: 'Unknown config' });
        const doc = await get(path);
        const text = doc ? await new Response(doc.stream).text() : '{}';
        return new Response(text, { headers: { ...cors(req), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' } });
      }
      if (req.method === 'POST') {
        if (!ingest) return json(req, 401, { error: 'Unauthorized' });
        const path = CONFIG_DOCS[url.searchParams.get('name') || ''];
        if (!path) return json(req, 404, { error: 'Unknown config' });
        const text = await req.text(); JSON.parse(text);
        await put(path, text, { contentType: 'application/json' });
        return json(req, 200, { ok: true, path });
      }
    }

    // compressed live snapshot for the dashboard (about 10x smaller)
    if (route === 'live' && req.method === 'GET' && url.searchParams.get('date') && (req.headers.get('accept-encoding') || '').includes('gzip')) {
      const date = url.searchParams.get('date') || '';
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        const gz = await getGzip(`live/${date}.json`);
        if (gz) {
          return new Response(gz.bytes, { headers: { ...cors(req), 'Content-Type': 'application/json; charset=utf-8', 'Content-Encoding': 'gzip', 'Cache-Control': 'private, no-store, max-age=0', 'X-Content-Type-Options': 'nosniff' } });
        }
      }
    }

    const handler = HANDLERS[route];
    if (!handler) return json(req, 404, { error: 'Not found', route });
    const out = await runHandler(handler, req, url, ingest);

    // keep the long-term history tables in Supabase up to date (what the Vercel deployment did)
    if (req.method === 'POST' && out.status === 200 && out.parsed && typeof out.parsed === 'object') {
      const doc: any = out.parsed;
      try {
        if (route === 'usage') await syncHourlyDoc(doc, doc.complete ? 'all' : 'recent');
        if (route === 'daily-report') await saveDailyReport({ ...doc, uploadedAt: new Date().toISOString() });
      } catch (e) { console.error('history sync failed', (e as Error)?.message); }
    }
    return new Response(out.body, { status: out.status, headers: { ...cors(req), 'Content-Type': 'application/json; charset=utf-8', ...out.headers } });
  } catch (error) {
    console.error('api error', route, (error as Error)?.message);
    return json(req, 500, { error: 'Server error' });
  }
});
