import { put } from './_store.js';
import { timingSafeEqual } from 'node:crypto';

// รับรายงานประจำวัน (16:00) จาก Agent แล้วเก็บเป็น reports/<date>-mac-<timestamp>.json
// การอ่านใช้ /api/reports (เลือกไฟล์ล่าสุดของวันนั้นให้อัตโนมัติ)
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_BODY_BYTES = 4 * 1024 * 1024;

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

export default async function handler(req, res) {
  if (req.method === 'GET' && req.query?.health === '1') {
    return send(res, 200, {
      ok: true,
      route: 'daily-report',
      blobConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
      ingestTokenConfigured: Boolean(process.env.FORTIGATE_INGEST_TOKEN),
    });
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return send(res, 405, { error: 'Method not allowed' });
  }
  if (!isAuthorized(req)) return send(res, 401, { error: 'Unauthorized' });

  try {
    const contentLength = Number(req.headers['content-length'] || 0);
    if (contentLength > MAX_BODY_BYTES) return send(res, 413, { error: 'Report exceeds 4 MiB limit' });
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (body.reportType !== 'daily-usage' || !Array.isArray(body.people)) {
      return send(res, 400, { error: 'Invalid daily report schema' });
    }
    if (!isValidDate(body.date)) return send(res, 400, { error: 'date must be YYYY-MM-DD' });
    if (body.people.length > 5000) return send(res, 413, { error: 'Too many rows' });

    const report = { ...body, uploadedAt: new Date().toISOString() };
    const serialized = JSON.stringify(report);
    if (Buffer.byteLength(serialized, 'utf8') > MAX_BODY_BYTES) {
      return send(res, 413, { error: 'Serialized report exceeds 4 MiB limit' });
    }
    const pathname = `reports/${body.date}-mac-${Date.now()}.json`;
    await put(pathname, serialized, {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'application/json',
    });
    return send(res, 200, { ok: true, date: body.date, people: body.people.length, pathname });
  } catch (error) {
    console.error('Daily report write failed:', error);
    return send(res, 500, { error: 'Could not save daily report' });
  }
}
