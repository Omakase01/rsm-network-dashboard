/* RSM Network — ต่อหน้าเว็บ (GitHub Pages) เข้ากับ API บน Supabase Edge Functions
   - เปลี่ยน /api/... เป็น https://<project>.supabase.co/functions/v1/api/...
   - /known-devices.json และ /report-roles.json อ่านจาก Supabase
   - ไม่ต้องล็อกอิน (ผู้ใช้ขอเอาหน้ารหัสผ่านออก 2026-12-12)
   ต้องโหลดไฟล์นี้ก่อนสคริปต์อื่นทั้งหมด */
(() => {
  'use strict';
  const API = window.RSM_API_BASE || 'https://jhcxgmkonxuwzvtolkkq.supabase.co/functions/v1/api';
  const CONFIG = { '/known-devices.json': 'known-devices', '/report-roles.json': 'report-roles' };
  window.RSM_API = API;
  try { localStorage.removeItem('rsm-dash-token'); } catch (e) { /* ไม่มี storage */ }

  const origFetch = window.fetch.bind(window);
  function target(url) {
    if (typeof url !== 'string') return null;
    const path = url.replace(/^https?:\/\/[^/]+/, '').replace(/^\/rsm-network-dashboard/, '');
    const base = path.split('?')[0];
    if (CONFIG[base]) return `${API}/config?name=${CONFIG[base]}`;
    if (base.startsWith('/api/')) return API + path.slice(4);
    return null;
  }
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const to = target(url);
    if (!to) return origFetch(input, init);
    const opts = { ...(init || {}), cache: 'no-store' };
    delete opts.credentials;
    return origFetch(to, opts);
  };
})();
