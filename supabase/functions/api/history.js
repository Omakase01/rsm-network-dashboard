import { sbEnabled, sbRpc } from './_supabase.js';

// Long-term history from Supabase (no 31-day limit)
//   GET /api/history?health=1
//   GET /api/history?from=2026-09-01&to=2026-12-07            summary per device + top providers + daily totals
//   GET /api/history?from=...&to=...&key=40:c2:ba:1f:76:da     same, for one device (providers + daily)
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 366;

function send(res, status, payload) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).end(JSON.stringify(payload));
}
function isValidDate(v) {
  if (!DATE_RE.test(String(v || ''))) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
const num = (v) => Number(v) || 0;

export default async function handler(req, res) {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return send(res, 405, { error: 'Method not allowed' }); }
  if (req.query?.health === '1') return send(res, 200, { ok: true, route: 'history', supabaseConfigured: sbEnabled() });
  if (!sbEnabled()) return send(res, 503, { error: 'ยังไม่ได้ตั้งค่า Supabase (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)' });

  const from = String(req.query?.from || ''); const to = String(req.query?.to || '');
  const key = req.query?.key ? String(req.query.key).slice(0, 100) : null;
  if (!isValidDate(from) || !isValidDate(to)) return send(res, 400, { error: 'from / to ต้องเป็น YYYY-MM-DD' });
  if (to < from) return send(res, 400, { error: 'วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม' });
  const days = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
  if (days > MAX_DAYS) return send(res, 400, { error: `เลือกช่วงได้ไม่เกิน ${MAX_DAYS} วัน` });

  try {
    const [summary, providers, daily] = await Promise.all([
      key ? Promise.resolve(null) : sbRpc('history_summary', { p_from: from, p_to: to }),
      sbRpc('history_providers', { p_from: from, p_to: to, p_key: key, p_limit: 40 }),
      sbRpc('history_daily', { p_from: from, p_to: to, p_key: key }),
    ]);
    const people = (summary || []).map((r) => ({
      tracking_key: r.tracking_key, mac: r.mac, active_days: num(r.active_days), bytes: num(r.bytes),
      work_bytes: num(r.work_bytes), off_hours_bytes: num(r.off_hours_bytes), sessions: num(r.sessions),
      nonwork_bytes: num(r.nonwork_bytes), nonwork_off_hours_bytes: num(r.nonwork_off_hours_bytes),
      first_day: r.first_day, last_day: r.last_day,
    }));
    const totals = people.reduce((t, p) => {
      ['bytes', 'work_bytes', 'off_hours_bytes', 'nonwork_bytes', 'nonwork_off_hours_bytes'].forEach((k) => { t[k] += p[k]; });
      return t;
    }, { bytes: 0, work_bytes: 0, off_hours_bytes: 0, nonwork_bytes: 0, nonwork_off_hours_bytes: 0 });
    return send(res, 200, {
      reportType: 'history', from, to, days, key, generatedAt: new Date().toISOString(),
      totals: { people: people.length, ...totals },
      people,
      providers: (providers || []).map((r) => ({ name: r.provider, category: r.category, nonwork: Boolean(r.nonwork), bytes: num(r.bytes), devices: num(r.devices) })),
      daily: (daily || []).map((r) => ({ day: r.day, devices: num(r.devices), bytes: num(r.bytes), off_hours_bytes: num(r.off_hours_bytes) })),
    });
  } catch (error) {
    console.error('history query failed:', error && error.message);
    return send(res, 500, { error: 'ดึงข้อมูลย้อนหลังไม่สำเร็จ' });
  }
}
