import { get, list, put } from './_store.js';
import { timingSafeEqual } from 'node:crypto';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const LIVE_PATH_RE = /^live\/(\d{4}-\d{2}-\d{2})\.json$/;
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
  if (req.method === 'GET') {
    if (req.query?.health === '1') {
      return send(res, 200, {
        ok: true,
        route: 'live-snapshot',
        blobConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
        ingestTokenConfigured: Boolean(process.env.FORTIGATE_INGEST_TOKEN),
        region: process.env.VERCEL_REGION || 'unknown',
      });
    }

    try {
      const date = String(req.query?.date || '');
      if (date) {
        if (!isValidDate(date)) return send(res, 400, { error: 'Invalid date' });
        const blob = await get(`live/${date}.json`, { access: 'private' });
        if (!blob) return send(res, 404, { error: 'Live snapshot not found', date });
        const body = await new Response(blob.stream).text();
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.status(200).end(body);
      }

      const { blobs } = await list({ prefix: 'live/', limit: 1000 });
      const dates = (blobs || [])
        .map((blob) => LIVE_PATH_RE.exec(blob.pathname)?.[1])
        .filter(Boolean)
        .sort((a, b) => b.localeCompare(a));
      const uniqueDates = [...new Set(dates)];
      return send(res, 200, { dates: uniqueDates, count: uniqueDates.length, storage: 'private' });
    } catch (error) {
      console.error('FortiGate live snapshot read failed:', error);
      return send(res, 500, { error: 'Could not read live snapshot' });
    }
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return send(res, 405, { error: 'Method not allowed' });
  }
  if (!isAuthorized(req)) return send(res, 401, { error: 'Unauthorized' });

  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const contentLength = Number(req.headers['content-length'] || 0);
    if (contentLength > MAX_BODY_BYTES) return send(res, 413, { error: 'Snapshot exceeds 4 MiB limit' });
    if (!isValidDate(body.date)) return send(res, 400, { error: 'date must be YYYY-MM-DD' });
    if (Number(body.schemaVersion) !== 2 || !Array.isArray(body.devices) || !Array.isArray(body.services)) {
      return send(res, 400, { error: 'Invalid MAC-centric snapshot schema' });
    }
    if (body.devices.length > 10000) return send(res, 413, { error: 'Too many devices in snapshot' });

    const snapshot = {
      ...body,
      live: true,
      lastUpdated: new Date().toISOString(),
      storagePath: `live/${body.date}.json`,
    };
    const serialized = JSON.stringify(snapshot);
    if (Buffer.byteLength(serialized, 'utf8') > MAX_BODY_BYTES) {
      return send(res, 413, { error: 'Serialized snapshot exceeds 4 MiB limit' });
    }

    const blob = await put(`live/${body.date}.json`, serialized, {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'application/json',
    });

    return send(res, 200, {
      ok: true,
      date: body.date,
      macCount: Number(snapshot.macCount || 0),
      sessionCount: Number(snapshot.sessionCount || 0),
      bytes: Number(snapshot.bytes || 0),
      lastUpdated: snapshot.lastUpdated,
      pathname: blob.pathname,
    });
  } catch (error) {
    console.error('FortiGate live snapshot write failed:', error);
    return send(res, 500, { error: 'Could not save live snapshot' });
  }
}
