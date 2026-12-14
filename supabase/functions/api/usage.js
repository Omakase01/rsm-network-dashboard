import { get, list, put } from './_store.js';
import { timingSafeEqual } from 'node:crypto';
import { loadAsn, asnLookup, classify, isPrivate } from './ip-info.js';

// รายงานการใช้งานตามช่วงเวลา (เลือกวัน/ชั่วโมงเริ่ม-สิ้นสุดได้เอง)
//   POST /api/usage                      Agent ส่งข้อมูลรายชั่วโมงของแต่ละวัน (usage/<date>.json)
//   GET  /api/usage?start=2026-12-03T16:00&end=2026-12-04T16:00   รวมเป็นรายงาน (end ไม่รวมชั่วโมงนั้น)
//   GET  /api/usage?dates=1              รายการวันที่ที่มีข้อมูล
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STAMP_RE = /^(\d{4}-\d{2}-\d{2})T(\d{2}):00$/;
const USAGE_RE = /^usage\/(\d{4}-\d{2}-\d{2})\.json$/;
const LIVE_RE = /^live\/(\d{4}-\d{2}-\d{2})\.json$/;
const MAX_BODY_BYTES = 4 * 1024 * 1024;
const MAX_HOURS = 31 * 24;
const MB = 1048576;
const DEFAULT_WORK = { days: [0, 1, 2, 3, 4, 5], dayNames: ['จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'], start: '08:00', end: '17:00' };

function send(res, status, payload) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).end(JSON.stringify(payload));
}

function isAuthorized(req) {
  const expected = process.env.FORTIGATE_INGEST_TOKEN || '';
  const authorization = String(req.headers.authorization || '');
  const supplied = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!expected || !supplied) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(supplied, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

function isValidDate(value) {
  if (!DATE_RE.test(String(value || ''))) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

// ชั่วโมงแบบนับจาก epoch (ใช้ UTC เป็นแค่ตัวนับ ไม่เกี่ยวกับเขตเวลา)
function parseStamp(value) {
  const m = STAMP_RE.exec(String(value || ''));
  if (!m || !isValidDate(m[1])) return null;
  const hour = Number(m[2]);
  if (hour > 24) return null;
  return Date.parse(`${m[1]}T00:00:00Z`) / 3600000 + hour;
}
const slotDate = (slot) => new Date(slot * 3600000).toISOString().slice(0, 10);
const slotHour = (slot) => new Date(slot * 3600000).getUTCHours();
const label = (slot) => `${slotDate(slot)} ${String(slotHour(slot)).padStart(2, '0')}:00`;

function isWork(date, hour, wh) {
  const wd = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7; // 0 = จันทร์
  return (wh.days || []).includes(wd) && hour >= parseInt(wh.start, 10) && hour < parseInt(wh.end, 10);
}

async function readJson(pathname) {
  const blob = await get(pathname, { access: 'private' });
  if (!blob) return null;
  return JSON.parse(await new Response(blob.stream).text());
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

async function listDates(prefix, re) {
  const dates = [];
  let cursor;
  do {
    const page = await list({ prefix, limit: 1000, cursor });
    for (const b of page.blobs || []) { const m = re.exec(b.pathname); if (m) dates.push(m[1]); }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return [...new Set(dates)].sort();
}

// วันที่ไม่มีข้อมูลรายชั่วโมงจาก Agent v3 แต่มีสรุปจาก Agent ตัวเก่า (live/<date>.json):
// แบ่งปริมาณของแต่ละเครื่องลงรายชั่วโมงตามช่วงเวลาที่เครื่องนั้นใช้งาน ถ่วงด้วยปริมาณรวมของทั้งบริษัทในแต่ละชั่วโมง
// และจำแนกบริการจากปลายทาง 25 อันดับแรกของแต่ละเครื่อง (ค่าประมาณ)
const LEGACY_OTHER = 'อื่น ๆ (ไม่มีรายละเอียด)';
function legacyDoc(live, db) {
  const date = String(live.date);
  const pad = (h) => String(h).padStart(2, '0');
  const prof = {};
  (live.activityByHour || []).forEach((x) => { prof[parseInt(String(x.hour), 10)] = Number(x.bytes) || 0; });
  const weights = (from, to) => {
    const hs = [];
    for (let h = from; h <= to; h++) hs.push([h, prof[h] || 1]);
    const sum = hs.reduce((s, [, w]) => s + w, 0) || 1;
    return hs.map(([h, w]) => [h, w / sum]);
  };
  const hourOf = (s) => {
    const m = /^(\d{4}-\d{2}-\d{2}) (\d{2})/.exec(String(s || ''));
    if (!m) return null;
    return m[1] < date ? 0 : m[1] > date ? 23 : Number(m[2]);
  };
  const cache = new Map();
  const providerOf = (ip) => {
    if (!cache.has(ip)) {
      if (isPrivate(ip)) cache.set(ip, { name: 'ระบบภายใน', category: 'Internal / LAN', nonwork: false });
      else {
        const org = asnLookup(db, ip);
        const c = classify('', org);
        cache.set(ip, { name: c.provider || org || 'ไม่ทราบ', category: c.category, nonwork: Boolean(c.nonwork) });
      }
    }
    return cache.get(ip);
  };
  const catalog = { [LEGACY_OTHER]: ['อื่น ๆ', false] };
  const devices = [];
  for (const d of live.devices || []) {
    const ips = (d.ips || []).filter(Boolean);
    const internal = d.internal === true || (d.internal !== false && (Boolean(d.mac) || ips.some((ip) => /^\d+\.\d+\.\d+\.\d+$/.test(ip) && isPrivate(ip))));
    const total = Number(d.bytes) || 0;
    const fh = hourOf(d.first_seen); const lh = hourOf(d.last_seen);
    if (!internal || !total || fh == null || lh == null || lh < fh) continue;
    const h = {};
    for (const [hr, w] of weights(fh, lh)) {
      const hh = pad(hr);
      h[hh] = [Math.round(total * w), Math.round((Number(d.sessions) || 0) * w),
        hr === fh ? String(d.first_seen).slice(11, 19) : `${hh}:00:00`, hr === lh ? String(d.last_seen).slice(11, 19) : `${hh}:59:59`];
    }
    const p = {};
    const add = (hh, name, amount) => { if (!h[hh] || !amount) return; p[hh] = p[hh] || {}; p[hh][name] = (p[hh][name] || 0) + amount; };
    let covered = 0;
    for (const a of d.activities || []) {
      const ip = a.destination_ip; const amount = Number(a.bytes) || 0;
      if (!ip || !amount || !/^\d+\.\d+\.\d+\.\d+$/.test(ip)) continue;
      const pr = providerOf(ip);
      catalog[pr.name] = [pr.category, pr.nonwork];
      const af = Math.max(fh, hourOf(a.first_seen) ?? fh); const al = Math.min(lh, hourOf(a.last_seen) ?? lh);
      for (const [hr, w] of weights(af, Math.max(af, al))) add(pad(hr), pr.name, Math.round(amount * w));
      covered += amount;
    }
    if (total > covered) for (const [hr, w] of weights(fh, lh)) add(pad(hr), LEGACY_OTHER, Math.round((total - covered) * w));
    devices.push({ k: d.tracking_key || d.mac || ips[0], mac: d.mac || null, ips: ips.slice(0, 10), hosts: (d.hostnames || []).slice(0, 5), h, p, b: {} });
  }
  return {
    schema: 'hourly-usage', version: 1, legacy: true, date,
    first: live.start ? `${date} ${live.start}` : '', last: live.end ? `${date} ${live.end}` : '',
    lines: live.logLinesRead || 0, complete: false, generatedAt: live.lastUpdated,
    workHours: DEFAULT_WORK, providers: catalog, devices,
  };
}

async function legacyDocs(dates) {
  let db = null;
  try { db = await loadAsn(); } catch (error) { console.error('asn load failed:', error && error.message); }
  return mapLimit(dates, 4, async (date) => {
    try {
      const live = await readJson(`live/${date}.json`);
      return live && Array.isArray(live.devices) ? legacyDoc({ ...live, date }, db) : null;
    } catch (error) {
      console.error('legacy read failed:', date, error && error.message);
      return null;
    }
  });
}

function buildReport(startSlot, endSlot, docs, legacyDates, offMin, nwMin) {
  const byDate = new Map(docs.filter(Boolean).map((d) => [d.date, d]));
  const latest = [...byDate.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
  const wh = (latest && latest.workHours) || DEFAULT_WORK;
  const catalog = {};
  byDate.forEach((d) => Object.assign(catalog, d.providers || {}));
  const people = new Map();
  const providerTotals = new Map();

  for (let slot = startSlot; slot < endSlot; slot++) {
    const date = slotDate(slot);
    const doc = byDate.get(date);
    if (!doc) continue;
    const hour = slotHour(slot);
    const hh = String(hour).padStart(2, '0');
    const work = isWork(date, hour, wh);
    for (const dev of doc.devices || []) {
      const hv = dev.h && dev.h[hh];
      const blocked = dev.b && dev.b[hh];
      if (!hv && !blocked) continue;
      let p = people.get(dev.k);
      if (!p) {
        p = { tracking_key: dev.k, mac: dev.mac || null, ips: new Set(), hostnames: new Set(), bytes: 0, sessions: 0,
          work_bytes: 0, off_hours_bytes: 0, off_hours_sessions: 0, off_hours_first: '', off_hours_last: '',
          first_seen: '', last_seen: '', nonwork_bytes: 0, nonwork_off_hours_bytes: 0,
          providers: new Map(), blocked: new Map(), hourly: [], nw_min: [] };
        people.set(dev.k, p);
      }
      (dev.ips || []).forEach((ip) => p.ips.add(ip));
      (dev.hosts || []).forEach((h) => p.hostnames.add(h));
      if (dev.fp && Object.keys(dev.fp).length) p.device_info = { ...(p.device_info || {}), ...dev.fp };
      if (hv) {
        const [amount, sessions, first, last] = hv;
        const fs = `${date} ${first || `${hh}:00:00`}`; const ls = `${date} ${last || `${hh}:59:59`}`;
        p.bytes += amount; p.sessions += sessions;
        p.hourly.push({ t: `${date} ${hh}:00`, bytes: amount });
        if (!p.first_seen || fs < p.first_seen) p.first_seen = fs;
        if (ls > p.last_seen) p.last_seen = ls;
        if (work) p.work_bytes += amount;
        else {
          p.off_hours_bytes += amount; p.off_hours_sessions += sessions;
          if (!p.off_hours_first || fs < p.off_hours_first) p.off_hours_first = fs;
          if (ls > p.off_hours_last) p.off_hours_last = ls;
        }
        const mh = (dev.m && dev.m[hh]) || {};
        for (const [name, amt] of Object.entries((dev.p && dev.p[hh]) || {})) {
          const [category, nonwork] = catalog[name] || ['อื่น ๆ', false];
          // Agent v3.4+: เวลาแรก/สุดท้ายระดับนาทีของบริการไม่เกี่ยวกับงาน
          const mm = mh[name];
          const pfs = mm && mm[1] ? `${date} ${mm[1]}:00` : fs; const pls = mm && mm[2] ? `${date} ${mm[2]}:59` : ls;
          let e = p.providers.get(name);
          if (!e) { e = { name, category, nonwork: Boolean(nonwork), bytes: 0, off_hours_bytes: 0, first_seen: pfs, last_seen: pls, minutes: 0 }; p.providers.set(name, e); }
          e.bytes += amt;
          if (mm) e.minutes = (e.minutes || 0) + (Number(mm[0]) || 0);
          if (pfs < e.first_seen) e.first_seen = pfs;
          if (pls > e.last_seen) e.last_seen = pls;
          if (!work) e.off_hours_bytes += amt;
          if (nonwork) { p.nonwork_bytes += amt; if (!work) p.nonwork_off_hours_bytes += amt; }
          providerTotals.set(name, (providerTotals.get(name) || 0) + amt);
        }
      }
      // นาทีที่ใช้บริการไม่เกี่ยวกับงาน (ใช้งานจริง) รายชั่วโมง: [เวลา, บริการ, นาที, HH:MM แรก, HH:MM สุดท้าย, bytes]
      for (const [name, v] of Object.entries((dev.m && dev.m[hh]) || {})) {
        if (Array.isArray(v)) p.nw_min.push([`${date} ${hh}:00`, name, Number(v[0]) || 0, v[1] || '', v[2] || '', Number(v[3]) || 0]);
      }
      for (const [key, count] of Object.entries(blocked || {})) {
        const [host = '', category = '', action = ''] = key.split('\t');
        const k = `${host}\t${category}`;
        let e = p.blocked.get(k);
        if (!e) { e = { host, category, action, count: 0, off_hours_count: 0 }; p.blocked.set(k, e); }
        e.count += count;
        if (!work) e.off_hours_count += count;
      }
    }
  }

  const totals = { bytes: 0, work_bytes: 0, off_hours_bytes: 0, nonwork_bytes: 0, nonwork_off_hours_bytes: 0 };
  const out = [...people.values()].map((p) => {
    const providers = [...p.providers.values()].sort((a, b) => b.bytes - a.bytes);
    const blocked = [...p.blocked.values()].sort((a, b) => b.count - a.count);
    Object.keys(totals).forEach((k) => { totals[k] += p[k]; });
    return {
      tracking_key: p.tracking_key, mac: p.mac, ips: [...p.ips].slice(0, 10), hostnames: [...p.hostnames].slice(0, 10),
      device_info: p.device_info || {},
      bytes: p.bytes, sessions: p.sessions, work_bytes: p.work_bytes, first_seen: p.first_seen, last_seen: p.last_seen,
      off_hours_bytes: p.off_hours_bytes, off_hours_sessions: p.off_hours_sessions,
      off_hours_first: p.off_hours_first, off_hours_last: p.off_hours_last,
      nonwork_bytes: p.nonwork_bytes, nonwork_off_hours_bytes: p.nonwork_off_hours_bytes,
      nonwork_providers: providers.filter((e) => e.nonwork).slice(0, 20),
      top_providers: providers.slice(0, 15),
      blocked: blocked.slice(0, 30), blocked_count: blocked.reduce((s, e) => s + e.count, 0),
      hourly: p.hourly,
      nonwork_minutes: p.nw_min,
    };
  }).sort((a, b) => (b.nonwork_bytes + b.off_hours_bytes) - (a.nonwork_bytes + a.off_hours_bytes) || b.bytes - a.bytes);

  const coverage = {};
  for (let day = Math.floor(startSlot / 24) * 24; day < endSlot; day += 24) {
    const date = slotDate(day);
    const doc = byDate.get(date);
    coverage[date] = doc
      ? { hourly: true, approx: Boolean(doc.legacy), first: doc.first, last: doc.last, lines: doc.lines, complete: Boolean(doc.complete), generatedAt: doc.generatedAt }
      : { hourly: false, legacy: legacyDates.has(date) };
  }

  return {
    reportType: 'range-usage', schemaVersion: 1,
    windowStart: label(startSlot), windowEnd: label(endSlot), hours: endSlot - startSlot,
    generatedAt: new Date().toISOString(),
    workHours: wh, dataCoverage: coverage,
    classification: (latest && latest.classification) || '',
    thresholds: { offHoursBytes: offMin, nonworkBytes: nwMin },
    totals: { people: out.length, ...totals,
      off_hours_people: out.filter((e) => e.off_hours_bytes >= offMin).length,
      nonwork_people: out.filter((e) => e.nonwork_bytes >= nwMin).length },
    providers: [...providerTotals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40)
      .map(([name, bytes]) => ({ name, bytes, category: (catalog[name] || [''])[0], nonwork: Boolean((catalog[name] || [])[1]) })),
    people: out,
  };
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    try {
      if (req.query?.health === '1') {
        return send(res, 200, { ok: true, route: 'usage', blobConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN) });
      }
      if (req.query?.dates === '1') {
        const [usage, live] = await Promise.all([listDates('usage/', USAGE_RE), listDates('live/', LIVE_RE)]);
        return send(res, 200, { dates: usage, legacyDates: live.filter((d) => !usage.includes(d)) });
      }
      const start = parseStamp(req.query?.start);
      const end = parseStamp(req.query?.end);
      if (start == null || end == null) return send(res, 400, { error: 'start / end ต้องเป็น YYYY-MM-DDTHH:00' });
      if (end <= start) return send(res, 400, { error: 'เวลาสิ้นสุดต้องหลังเวลาเริ่ม' });
      if (end - start > MAX_HOURS) return send(res, 400, { error: 'เลือกช่วงได้ไม่เกิน 31 วัน' });
      const offMin = Math.max(0, Number(req.query?.offMb ?? 5)) * MB;
      const nwMin = Math.max(0, Number(req.query?.nwMb ?? 1)) * MB;
      const dates = [];
      for (let d = Math.floor(start / 24) * 24; d < end; d += 24) dates.push(slotDate(d));
      const [docs, live] = await Promise.all([
        mapLimit(dates, 8, (date) => readJson(`usage/${date}.json`).catch(() => null)),
        listDates('live/', LIVE_RE).catch(() => []),
      ]);
      // วันที่ยังไม่มีข้อมูลจาก Agent v3 แต่มีข้อมูลจาก Agent ตัวเก่า: ใช้ค่าประมาณแทน
      const liveSet = new Set(live);
      const missing = dates.filter((date, i) => !docs[i] && liveSet.has(date));
      if (missing.length && req.query?.legacy !== '0') {
        const extra = await legacyDocs(missing);
        missing.forEach((date, i) => { if (extra[i]) docs[dates.indexOf(date)] = extra[i]; });
      }
      return send(res, 200, buildReport(start, end, docs, liveSet, offMin, nwMin));
    } catch (error) {
      console.error('usage report failed:', error);
      return send(res, 500, { error: 'สร้างรายงานไม่สำเร็จ' });
    }
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return send(res, 405, { error: 'Method not allowed' });
  }
  if (!isAuthorized(req)) return send(res, 401, { error: 'Unauthorized' });
  try {
    if (Number(req.headers['content-length'] || 0) > MAX_BODY_BYTES) return send(res, 413, { error: 'เกิน 4 MiB' });
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (body.schema !== 'hourly-usage' || !isValidDate(body.date) || !Array.isArray(body.devices)) {
      return send(res, 400, { error: 'Invalid hourly-usage payload' });
    }
    if (body.devices.length > 5000) return send(res, 413, { error: 'Too many devices' });
    const serialized = JSON.stringify({ ...body, receivedAt: new Date().toISOString() });
    if (Buffer.byteLength(serialized, 'utf8') > MAX_BODY_BYTES) return send(res, 413, { error: 'เกิน 4 MiB' });
    const blob = await put(`usage/${body.date}.json`, serialized, {
      access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json',
    });
    return send(res, 200, { ok: true, date: body.date, devices: body.devices.length, pathname: blob.pathname });
  } catch (error) {
    console.error('usage write failed:', error);
    return send(res, 500, { error: 'Could not save usage data' });
  }
}
