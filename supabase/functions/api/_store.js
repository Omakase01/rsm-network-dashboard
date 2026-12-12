// Drop-in replacement for the parts of @vercel/blob this project uses (get / put / list),
// backed by the Supabase table public.store_docs. Runs inside a Supabase Edge Function.
// live/<date>.json is also stored gzip+base64 in body_gz, so the dashboard can read it
// compressed (about 10x less database and network egress).
const URL_ = () => String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = () => String(process.env.SUPABASE_SERVICE_ROLE_KEY || '');

async function rest(path, init = {}, timeoutMs = 20000) {
  if (!URL_() || !KEY()) throw new Error('Supabase store not configured');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${URL_()}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: KEY(), Authorization: `Bearer ${KEY()}`, ...(init.headers || {}) },
      signal: ctrl.signal,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`store ${res.status}: ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
  } finally { clearTimeout(t); }
}

export async function gzipBase64(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  return Buffer.from(bytes).toString('base64');
}

export async function put(pathname, body, opts = {}) {
  const text = typeof body === 'string' ? body : Buffer.isBuffer(body) ? body.toString('utf8') : String(body);
  const uploadedAt = new Date();
  const contentType = opts.contentType || 'application/json';
  const row = { path: pathname, body: text, size: Buffer.byteLength(text, 'utf8'), content_type: contentType, uploaded_at: uploadedAt.toISOString() };
  if (pathname.startsWith('live/')) row.body_gz = await gzipBase64(text);
  await rest('store_docs?on_conflict=path', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([row]),
  });
  return { pathname, url: '', downloadUrl: '', contentType, uploadedAt };
}

export async function get(pathname) {
  const rows = await rest(`store_docs?path=eq.${encodeURIComponent(pathname)}&select=body,size,content_type,uploaded_at&limit=1`);
  const r = rows && rows[0];
  if (!r) return null;
  return { stream: new Response(r.body).body, pathname, size: r.size, contentType: r.content_type, uploadedAt: new Date(r.uploaded_at), statusCode: 200 };
}

// gzip bytes of a stored doc (live/ only); null when not available
export async function getGzip(pathname) {
  const rows = await rest(`store_docs?path=eq.${encodeURIComponent(pathname)}&select=body_gz,uploaded_at&limit=1`);
  const r = rows && rows[0];
  if (!r || !r.body_gz) return null;
  return { bytes: new Uint8Array(Buffer.from(r.body_gz, 'base64')), uploadedAt: r.uploaded_at };
}

export async function list(opts = {}) {
  const limit = Math.max(1, Math.min(Number(opts.limit) || 1000, 1000));
  const offset = Math.max(0, Number(opts.cursor) || 0);
  const prefix = String(opts.prefix || '');
  const rows = await rest(`store_docs?path=like.${encodeURIComponent(prefix + '*')}&select=path,size,uploaded_at&order=path.asc&limit=${limit + 1}&offset=${offset}`);
  const matched = (rows || []).filter((r) => r.path.startsWith(prefix));
  const hasMore = matched.length > limit;
  const blobs = matched.slice(0, limit).map((r) => ({ pathname: r.path, size: r.size, uploadedAt: new Date(r.uploaded_at), url: '', downloadUrl: '' }));
  return { blobs, hasMore, cursor: hasMore ? String(offset + limit) : undefined };
}
