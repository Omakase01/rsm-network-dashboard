// Supabase mirror for long-term history (Vercel Blob stays the primary store for the live dashboard).
// Uses the PostgREST HTTP API directly - no extra npm dependency.
// Env (Vercel): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   (server-side only, never sent to the browser)

const URL_ = () => String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = () => String(process.env.SUPABASE_SERVICE_ROLE_KEY || '');
const CHUNK = 1000;
const DEFAULT_WORK = { days: [0, 1, 2, 3, 4, 5], start: '08:00', end: '17:00' };

export const sbEnabled = () => Boolean(URL_() && KEY());

function headers(extra = {}) {
  return { apikey: KEY(), Authorization: `Bearer ${KEY()}`, 'Content-Type': 'application/json', ...extra };
}

async function call(path, init = {}, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${URL_()}/rest/v1/${path}`, { ...init, signal: ctrl.signal });
    const text = await res.text();
    if (!res.ok) throw new Error(`Supabase ${res.status}: ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
  } finally { clearTimeout(t); }
}

export async function sbUpsert(table, rows, onConflict) {
  for (let i = 0; i < rows.length; i += CHUNK) {
    await call(`${table}?on_conflict=${encodeURIComponent(onConflict)}`, {
      method: 'POST',
      headers: headers({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify(rows.slice(i, i + CHUNK)),
    });
  }
  return rows.length;
}

export async function sbRpc(fn, args) {
  return call(`rpc/${fn}`, { method: 'POST', headers: headers(), body: JSON.stringify(args) }, 25000);
}

// Current date/hour in Asia/Bangkok (UTC+7, no DST)
export function bangkokNow() {
  const d = new Date(Date.now() + 7 * 3600000);
  return { date: d.toISOString().slice(0, 10), hour: d.getUTCHours() };
}

function isWork(date, hour, wh) {
  const w = wh && Array.isArray(wh.days) ? wh : DEFAULT_WORK;
  const wd = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7; // 0 = Monday
  return w.days.includes(wd) && hour >= parseInt(w.start, 10) && hour < parseInt(w.end, 10);
}

const toTime = (v) => (/^\d{2}:\d{2}:\d{2}$/.test(String(v || '')) ? v : null);

/**
 * Mirror one hourly-usage document (usage/<date>.json) into Supabase.
 * mode 'recent' = only the current and previous hour of today (cheap, runs every 60 s)
 * mode 'all'    = every hour in the document (past days, complete docs, backfill)
 */
export async function syncHourlyDoc(doc, mode = 'recent') {
  if (!sbEnabled() || !doc || doc.schema !== 'hourly-usage' || !Array.isArray(doc.devices)) return { skipped: true };
  const date = String(doc.date);
  const now = bangkokNow();
  const all = mode === 'all' || doc.complete || date < now.date;
  const keep = (hh) => all || Number(hh) >= now.hour - 1;
  const wh = doc.workHours || DEFAULT_WORK;

  const providers = Object.entries(doc.providers || {}).map(([name, v]) => ({
    name, category: String((v && v[0]) || 'อื่น ๆ'), nonwork: Boolean(v && v[1]), updated_at: new Date().toISOString(),
  }));
  const devices = []; const dh = []; const pd = []; const bh = [];
  // Provider totals are per day (whole day recomputed from the doc). Refresh them every ~10 min, or on full syncs.
  const doProviders = all || new Date().getUTCMinutes() % 10 === 0;

  for (const d of doc.devices) {
    const key = String(d.k || d.mac || (d.ips || [])[0] || '');
    if (!key) continue;
    devices.push({ tracking_key: key, mac: d.mac || null, last_ips: (d.ips || []).slice(0, 10),
      hostnames: (d.hosts || []).slice(0, 10), last_date: date, updated_at: new Date().toISOString() });
    for (const [hh, v] of Object.entries(d.h || {})) {
      if (!keep(hh) || !Array.isArray(v)) continue;
      dh.push({ day: date, hour: Number(hh), tracking_key: key, bytes: Math.round(Number(v[0]) || 0),
        sessions: Math.round(Number(v[1]) || 0), first_seen: toTime(v[2]), last_seen: toTime(v[3]),
        is_work: isWork(date, Number(hh), wh) });
    }
    if (doProviders) {
      const agg = new Map();
      for (const [hh, map] of Object.entries(d.p || {})) {
        if (!d.h || !d.h[hh]) continue;
        const hour = Number(hh); const work = isWork(date, hour, wh);
        for (const [provider, raw] of Object.entries(map || {})) {
          const bytes = Math.round(Number(raw) || 0);
          if (!bytes) continue;
          const e = agg.get(provider) || { day: date, tracking_key: key, provider, bytes: 0, off_hours_bytes: 0, first_hour: hour, last_hour: hour };
          e.bytes += bytes; if (!work) e.off_hours_bytes += bytes;
          e.first_hour = Math.min(e.first_hour, hour); e.last_hour = Math.max(e.last_hour, hour);
          agg.set(provider, e);
        }
      }
      pd.push(...agg.values());
    }
    for (const [hh, map] of Object.entries(d.b || {})) {
      if (!keep(hh)) continue;
      const merged = new Map();
      for (const [k, hits] of Object.entries(map || {})) {
        const [host = '', category = '', action = ''] = k.split('\t');
        const id = `${host}\t${category}`;
        const e = merged.get(id) || { day: date, hour: Number(hh), tracking_key: key, host, category, action, hits: 0 };
        e.hits += Number(hits) || 0;
        merged.set(id, e);
      }
      bh.push(...merged.values());
    }
  }

  // providers + devices first (lookup tables), then the fact tables
  if (providers.length) await sbUpsert('providers', providers, 'name');
  if (devices.length) await sbUpsert('devices', devices, 'tracking_key');
  if (dh.length) await sbUpsert('device_hourly', dh, 'day,hour,tracking_key');
  if (pd.length) await sbUpsert('provider_daily', pd, 'day,tracking_key,provider');
  if (bh.length) await sbUpsert('blocked_hourly', bh, 'day,hour,tracking_key,host,category');
  await sbUpsert('sync_log', [{ day: date, source: all ? 'full' : 'recent', complete: Boolean(doc.complete),
    devices: devices.length, synced_at: new Date().toISOString() }], 'day');
  return { date, mode: all ? 'all' : 'recent', deviceHours: dh.length, providerRows: pd.length, blockedRows: bh.length };
}

export async function saveDailyReport(report) {
  if (!sbEnabled() || !report || !report.date) return { skipped: true };
  await sbUpsert('daily_reports', [{ day: report.date, uploaded_at: report.uploadedAt || new Date().toISOString(),
    people: Array.isArray(report.people) ? report.people.length : 0, payload: report }], 'day');
  return { date: report.date };
}
