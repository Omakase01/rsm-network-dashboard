import { get, put } from './_store.js';
import { timingSafeEqual } from 'node:crypto';

const OWNERS_PATH = 'mapping/owners.json';
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_ENTRIES = 5000;
const SEED = { '9c:c7:d3:f2:d5:d2': { owner_name: 'ปัญญากร ชะอุ่มประโคน', employee_id: 'RDC0783' } };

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

function normMac(value) {
  const hex = String(value ?? '').replace(/[^0-9a-f]/gi, '').toLowerCase();
  return hex.length === 12 ? hex.match(/../g).join(':') : '';
}

function clean(value, max) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
}

async function readJson(req) {
  let body = req.body;
  if (body === undefined || body === null) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) throw new Error('too_large');
      chunks.push(chunk);
    }
    body = Buffer.concat(chunks).toString('utf8');
  }
  if (Buffer.isBuffer(body)) body = body.toString('utf8');
  if (typeof body === 'string') {
    if (Buffer.byteLength(body) > MAX_BODY_BYTES) throw new Error('too_large');
    return JSON.parse(body);
  }
  return body;
}

function buildOwners(payload) {
  const owners = {};
  const add = (mac, name, id) => {
    const key = normMac(mac);
    const owner_name = clean(name, 120);
    const employee_id = clean(id, 40);
    if (key && (owner_name || employee_id)) owners[key] = { owner_name, employee_id };
  };
  if (Array.isArray(payload?.rows)) {
    for (const row of payload.rows) add(row?.mac, row?.owner_name, row?.employee_id);
  } else if (payload?.owners && typeof payload.owners === 'object') {
    for (const [mac, info] of Object.entries(payload.owners)) add(mac, info?.owner_name, info?.employee_id);
  }
  return owners;
}

async function loadOwners() {
  try {
    const file = await get(OWNERS_PATH, { access: 'private' });
    if (file && file.stream) return JSON.parse(await new Response(file.stream).text());
  } catch (error) {
    console.error('owners read failed', error && error.message);
  }
  return { updatedAt: null, count: Object.keys(SEED).length, owners: SEED, source: 'seed' };
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    if (req.query?.health === '1') {
      return send(res, 200, {
        ok: true,
        route: 'owners',
        blobConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
        ingestTokenConfigured: Boolean(process.env.FORTIGATE_INGEST_TOKEN),
      });
    }
    const doc = await loadOwners();
    // เติมชื่อให้ MAC อื่นของเครื่องเดียวกัน (เช่น WiFi กับสาย LAN) ที่ Agent เรียนรู้จากชื่อเครื่อง — ไม่ทับข้อมูลจาก Sheet
    try {
      const file = await get('config/owner-aliases.json', { access: 'private' });
      const al = file && file.stream ? JSON.parse(await new Response(file.stream).text()) : null;
      const owners = { ...(doc.owners || {}) };
      let added = 0;
      for (const [mac, info] of Object.entries((al && al.aliases) || {})) {
        const key = normMac(mac);
        if (!key || owners[key] || !info) continue;
        const owner_name = clean(info.owner_name, 120); const employee_id = clean(info.employee_id, 40);
        if (!owner_name && !employee_id) continue;
        owners[key] = { owner_name, employee_id, alias_of: normMac(info.alias_of) || '' };
        added++;
      }
      return send(res, 200, { ...doc, owners, aliases: added });
    } catch (error) {
      console.error('owner aliases read failed', error && error.message);
      return send(res, 200, doc);
    }
  }

  if (req.method === 'POST') {
    if (!isAuthorized(req)) return send(res, 401, { ok: false, error: 'unauthorized' });
    let payload;
    try {
      payload = await readJson(req);
    } catch (error) {
      const tooLarge = error && error.message === 'too_large';
      return send(res, tooLarge ? 413 : 400, { ok: false, error: tooLarge ? 'body_too_large' : 'invalid_json' });
    }
    const owners = buildOwners(payload);
    const count = Object.keys(owners).length;
    if (count === 0) return send(res, 400, { ok: false, error: 'no_valid_rows' });
    if (count > MAX_ENTRIES) return send(res, 413, { ok: false, error: 'too_many_rows' });
    const body = JSON.stringify({ updatedAt: new Date().toISOString(), count, owners });
    await put(OWNERS_PATH, body, {
      access: 'private',
      allowOverwrite: true,
      addRandomSuffix: false,
      contentType: 'application/json',
    });
    return send(res, 200, { ok: true, count });
  }

  res.setHeader('Allow', 'GET, POST');
  return send(res, 405, { ok: false, error: 'method_not_allowed' });
}
