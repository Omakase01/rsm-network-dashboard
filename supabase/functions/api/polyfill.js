// Node globals that the original Vercel (Node.js) handlers expect
import { Buffer } from 'node:buffer';
if (!globalThis.Buffer) globalThis.Buffer = Buffer;
// process.env is rewritten to globalThis.__ENV at bundle time (the Supabase runtime cannot set env vars)
let snapshot = {};
try { snapshot = Deno.env.toObject(); } catch (e) {
  for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'FORTIGATE_INGEST_TOKEN', 'FORTIGATE_INGEST_TOKEN_SHA256', 'DASHBOARD_PASSWORD', 'DASHBOARD_PASSWORD_SHA256']) { const v = Deno.env.get(k); if (v) snapshot[k] = v; }
}
globalThis.__ENV = snapshot;
