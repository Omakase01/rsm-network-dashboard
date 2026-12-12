import { get, put } from './_store.js';
import dns from 'node:dns';
import zlib from 'node:zlib';

// ถอดรหัส IP ปลายทาง: เจ้าของ IP (ASN จากฐานข้อมูล ip-location-db) + ชื่อโดเมนจาก Reverse DNS (PTR)
// แล้วจำแนกเป็นบริการ เช่น Facebook / TikTok / YouTube
// GET /api/ip-info?ips=1.2.3.4,5.6.7.8   (สูงสุด 60 IP ต่อครั้ง)
const PTR_CACHE_PATH = 'cache/ip-ptr.json';
const PTR_TTL_MS = 14 * 24 * 3600 * 1000;
const PTR_EMPTY_TTL_MS = 3 * 24 * 3600 * 1000;
const ASN_LATEST_URL = 'https://registry.npmjs.org/@ip-location-db/asn/latest';
const ASN_FILE = 'package/asn-ipv4-num.csv';
const ASN_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
const MAX_IPS = 60;
const MAX_CACHE = 40000;
const CONCURRENCY = 12;
const IPV4_RE = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

const RULES = [
  [/facebook|meta platforms|fbcdn|instagram|whatsapp/i, 'Facebook / Instagram', 'Social Media', true],
  [/bytedance|tiktok|byteplus|byteoversea|ibytedtos|tiktokcdn/i, 'TikTok', 'Social Media', true],
  [/twitter|x corp|twimg/i, 'X (Twitter)', 'Social Media', true],
  [/youtube|googlevideo|ytimg/i, 'YouTube', 'Video Streaming', true],
  [/netflix|nflxvideo|nflxso/i, 'Netflix', 'Video Streaming', true],
  [/twitch|ttvnw/i, 'Twitch', 'Video Streaming', true],
  [/disney|bamtech|bamgrid/i, 'Disney+', 'Video Streaming', true],
  [/spotify|joox/i, '', 'Music Streaming', true],
  [/valve|steam|riot games|riotgames|roblox|epic games|epicgames|garena|blizzard|activision|electronic arts|ubisoft|sony interactive|playstation|nintendo|mihoyo|cognosphere|hoyoverse|krafton|moonton|supercell|nexon|ncsoft|level infinite|netease game/i, '', 'Games', true],
  [/shopee|lazada/i, '', 'Online Shopping', true],
  [/discord/i, 'Discord', 'Chat', true],
  [/^line |line corp|line plus|ly corporation|naver|line-apps|\.line\.me/i, 'LINE', 'Chat', false],
  [/google|1e100\.net|gstatic/i, 'Google', 'Google', false],
  [/microsoft|msedge|windowsupdate|azure|msft|office|outlook|live\.com/i, 'Microsoft', 'Microsoft / Windows', false],
  [/zoom/i, 'Zoom', 'Meeting', false],
  [/apple|icloud|aaplimg/i, 'Apple', 'Apple', false],
  [/amazon|aws/i, 'Amazon AWS', 'Cloud / CDN', false],
  [/cloudflare|akamai|fastly|edgecast|edgio|cdn77|bunny|limelight|stackpath|cdnetworks|tencent|alibaba|taobao|datapacket|digitalocean|g-core|gcore|zscaler/i, '', 'Cloud / CDN', false],
  [/advanced wireless|\bawn\b|awn-|sbn-|sbn\.co\.th|aisfibre|^ais |ais-/i, 'AIS (cache/CDN ในไทย)', 'ISP ไทย / Cache', false],
  [/triple t|3bb|jasmine|jastel/i, '3BB (cache/CDN ในไทย)', 'ISP ไทย / Cache', false],
  [/true internet|truenet|true-|true move|totalaccess|total access|dtac/i, 'True / dtac (cache/CDN ในไทย)', 'ISP ไทย / Cache', false],
  [/national telecom|tot public|cat telecom|\bntplc\b/i, 'NT (cache/CDN ในไทย)', 'ISP ไทย / Cache', false],
  [/cs loxinfo|symphony|internet thailand|ntt/i, '', 'ISP ไทย / Cache', false],
];
const SECOND_LEVEL = new Set(['co.th', 'ac.th', 'go.th', 'in.th', 'or.th', 'net.th', 'mi.th', 'com.sg', 'com.au', 'co.uk',
  'co.jp', 'ne.jp', 'com.cn', 'com.hk', 'com.tw', 'com.my', 'com.vn', 'com.ph', 'co.id', 'co.kr', 'net.au', 'com.br']);

const resolver = new dns.promises.Resolver({ timeout: 2500, tries: 1 });

function send(res, status, payload) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).end(JSON.stringify(payload));
}

function ipNum(ip) {
  const p = ip.split('.').map(Number);
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}

function isPrivate(ip) {
  const [a, b] = ip.split('.').map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
    || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

function registrableDomain(host) {
  const labels = String(host || '').toLowerCase().replace(/\.$/, '').replace(/\.in-addr\.arpa$/, '').split('.').filter(Boolean);
  if (labels.length < 2 || labels.every((l) => /^\d+$/.test(l))) return '';
  const last2 = labels.slice(-2).join('.');
  return SECOND_LEVEL.has(last2) && labels.length >= 3 ? labels.slice(-3).join('.') : last2;
}

function classify(ptr, org) {
  for (const [re, provider, category, nonwork] of RULES) {
    if ((ptr && re.test(ptr)) || (org && re.test(org))) {
      return { provider: provider || org || registrableDomain(ptr), category, nonwork };
    }
  }
  return { provider: org || registrableDomain(ptr) || '', category: org ? 'อื่น ๆ' : 'ไม่ทราบ', nonwork: false };
}

// ------------------------------------------------------------------ ASN database (เก็บในหน่วยความจำของ function)
let ASN = null;
let ASN_LOADING = null;

function extractFromTar(buf, wanted) {
  let off = 0;
  while (off + 512 <= buf.length) {
    const name = buf.toString('utf8', off, off + 100).replace(/\0[\s\S]*$/, '');
    if (!name) break;
    const prefix = buf.toString('utf8', off + 345, off + 500).replace(/\0[\s\S]*$/, '');
    const size = parseInt(buf.toString('utf8', off + 124, off + 136).replace(/\0[\s\S]*$/, '').trim() || '0', 8) || 0;
    const full = prefix ? `${prefix}/${name}` : name;
    off += 512;
    if (full === wanted) return buf.subarray(off, off + size);
    off += Math.ceil(size / 512) * 512;
  }
  return null;
}

function parseAsnCsv(text) {
  const lines = text.split('\n');
  const starts = new Uint32Array(lines.length);
  const ends = new Uint32Array(lines.length);
  const idx = new Uint32Array(lines.length);
  const orgs = [];
  const orgPos = new Map();
  let n = 0;
  for (const line of lines) {
    if (!line) continue;
    const c1 = line.indexOf(','); const c2 = line.indexOf(',', c1 + 1); const c3 = line.indexOf(',', c2 + 1);
    if (c3 < 0) continue;
    let org = line.slice(c3 + 1).trim();
    if (org.startsWith('"') && org.endsWith('"')) org = org.slice(1, -1).replace(/""/g, '"');
    let pos = orgPos.get(org);
    if (pos === undefined) { pos = orgs.length; orgs.push(org); orgPos.set(org, pos); }
    starts[n] = Number(line.slice(0, c1));
    ends[n] = Number(line.slice(c1 + 1, c2));
    idx[n] = pos;
    n++;
  }
  return { starts: starts.subarray(0, n), ends: ends.subarray(0, n), idx: idx.subarray(0, n), orgs, loadedAt: Date.now() };
}

async function loadAsn() {
  if (ASN && Date.now() - ASN.loadedAt < ASN_MAX_AGE_MS) return ASN;
  if (!ASN_LOADING) {
    ASN_LOADING = (async () => {
      const meta = await (await fetch(ASN_LATEST_URL)).json();
      const tgz = Buffer.from(await (await fetch(meta.dist.tarball)).arrayBuffer());
      const csv = extractFromTar(zlib.gunzipSync(tgz), ASN_FILE);
      if (!csv) throw new Error('asn csv not found in package');
      const db = parseAsnCsv(csv.toString('utf8'));
      db.version = meta.version;
      ASN = db;
      return db;
    })().finally(() => { ASN_LOADING = null; });
  }
  return ASN_LOADING;
}

function asnLookup(db, ip) {
  if (!db) return '';
  const v = ipNum(ip);
  let lo = 0; let hi = db.starts.length - 1; let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (db.starts[mid] <= v) { found = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return found >= 0 && db.ends[found] >= v ? db.orgs[db.idx[found]] : '';
}

// ------------------------------------------------------------------ reverse DNS (cache ใน Blob)
async function withTimeout(promise, ms) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms); })]);
  } finally {
    clearTimeout(timer);
  }
}

async function lookupPtr(ip) {
  try {
    const names = await withTimeout(resolver.reverse(ip), 2500);
    return (names && names[0]) || '';
  } catch {
    return '';
  }
}

async function loadPtrCache() {
  try {
    const file = await get(PTR_CACHE_PATH, { access: 'private' });
    if (file && file.stream) {
      const data = JSON.parse(await new Response(file.stream).text());
      if (data && data.ips) return data;
    }
  } catch (error) {
    console.error('ptr cache read failed', error && error.message);
  }
  return { v: 1, ips: {} };
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]);
    }
  }));
  return out;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return send(res, 405, { error: 'Method not allowed' });
  }
  if (req.query?.health === '1') {
    let asn = null;
    try { const db = await loadAsn(); asn = { ranges: db.starts.length, version: db.version }; } catch (e) { asn = { error: e.message }; }
    return send(res, 200, { ok: true, route: 'ip-info', asn });
  }
  const ips = [...new Set(String(req.query?.ips || '').split(',').map((s) => s.trim()).filter((s) => IPV4_RE.test(s)))];
  if (!ips.length) return send(res, 400, { error: 'ips=1.2.3.4,5.6.7.8 required' });
  if (ips.length > MAX_IPS) return send(res, 413, { error: `max ${MAX_IPS} ips per request` });

  const publicIps = ips.filter((ip) => !isPrivate(ip));
  const [db, cache] = await Promise.all([
    loadAsn().catch((error) => { console.error('asn db load failed', error && error.message); return null; }),
    loadPtrCache(),
  ]);
  const now = Date.now();
  const fresh = (e) => e && now - e.t < (e.ptr ? PTR_TTL_MS : PTR_EMPTY_TTL_MS);
  const todo = publicIps.filter((ip) => !fresh(cache.ips[ip]));
  if (todo.length) {
    const found = await mapLimit(todo, CONCURRENCY, async (ip) => [ip, await lookupPtr(ip)]);
    for (const [ip, ptr] of found) cache.ips[ip] = { ptr, t: now };
    const keys = Object.keys(cache.ips);
    if (keys.length > MAX_CACHE) {
      keys.sort((a, b) => cache.ips[a].t - cache.ips[b].t).slice(0, keys.length - MAX_CACHE).forEach((k) => delete cache.ips[k]);
    }
    try {
      await put(PTR_CACHE_PATH, JSON.stringify(cache), {
        access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json',
      });
    } catch (error) {
      console.error('ptr cache write failed', error && error.message);
    }
  }

  const results = {};
  for (const ip of ips) {
    if (isPrivate(ip)) {
      results[ip] = { ip, ptr: '', domain: '', org: '', provider: 'ระบบภายใน', category: 'Internal / LAN', nonwork: false };
      continue;
    }
    const ptr = (cache.ips[ip] && cache.ips[ip].ptr) || '';
    const org = asnLookup(db, ip);
    results[ip] = { ip, ptr, domain: registrableDomain(ptr), org, ...classify(ptr, org) };
  }
  return send(res, 200, { results, ptrLookups: todo.length, asnDb: db ? db.version : null });
}

// ใช้ร่วมกับ /api/usage (สร้างรายงานจากข้อมูล Agent ตัวเก่า)
export { loadAsn, asnLookup, classify, isPrivate };
