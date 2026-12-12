import { get, list } from './_store.js';

const REPORT_RE = /^reports\/(\d{4}-\d{2}-\d{2})-mac-(\d+)\.json$/;

function send(res, status, payload) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.status(status).end(JSON.stringify(payload));
}

async function latestReportForDate(date) {
  const { blobs } = await list({ prefix: `reports/${date}-mac-`, limit: 100 });
  const candidates = (blobs || [])
    .filter((blob) => REPORT_RE.test(blob.pathname))
    .sort((a, b) => Number(b.uploadedAt || 0) - Number(a.uploadedAt || 0));
  return candidates[0] || null;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return send(res, 405, { error: 'Method not allowed' });
  }

  try {
    const date = String(req.query?.date || '');
    if (date) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return send(res, 400, { error: 'Invalid date' });
      const blob = await latestReportForDate(date);
      if (!blob) return send(res, 404, { error: 'Report not found', date });
      const file = await get(blob.pathname, { access: 'private' });
      if (!file) return send(res, 404, { error: 'Report not found', date });
      const body = await new Response(file.stream).text();
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.status(200).end(body);
    }

    const { blobs } = await list({ prefix: 'reports/', limit: 1000 });
    const latest = new Map();
    for (const blob of blobs || []) {
      const match = REPORT_RE.exec(blob.pathname);
      if (!match) continue;
      const reportDate = match[1];
      const current = latest.get(reportDate);
      if (!current || Number(blob.uploadedAt || 0) > Number(current.uploadedAt || 0)) latest.set(reportDate, blob);
    }
    return send(res, 200, {
      dates: [...latest.keys()].sort((a, b) => b.localeCompare(a)),
      count: latest.size,
      storage: 'private',
    });
  } catch (error) {
    console.error('FortiGate report read failed:', error);
    return send(res, 500, { error: 'Could not read reports from private storage' });
  }
}
