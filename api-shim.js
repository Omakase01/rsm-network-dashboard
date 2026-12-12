/* RSM Network — ต่อหน้าเว็บ (GitHub Pages) เข้ากับ API บน Supabase Edge Functions
   - เปลี่ยน /api/... เป็น https://<project>.supabase.co/functions/v1/api/...
   - /known-devices.json และ /report-roles.json อ่านจาก Supabase (ไม่เก็บไว้ใน repo สาธารณะ)
   - ต้องล็อกอินด้วยรหัสผ่านแดชบอร์ดก่อน (โทเคนอายุ 7 วัน เก็บในเครื่องนี้)
   ต้องโหลดไฟล์นี้ก่อนสคริปต์อื่นทั้งหมด */
(() => {
  'use strict';
  const API = window.RSM_API_BASE || 'https://jhcxgmkonxuwzvtolkkq.supabase.co/functions/v1/api';
  const KEY = 'rsm-dash-token';
  const CONFIG = { '/known-devices.json': 'known-devices', '/report-roles.json': 'report-roles' };
  const store = {
    get() { try { const t = JSON.parse(localStorage.getItem(KEY) || 'null'); return t && t.exp > Date.now() ? t.token : ''; } catch (e) { return ''; } },
    set(t) { try { localStorage.setItem(KEY, JSON.stringify(t)); } catch (e) { /* ไม่มี storage */ } },
    clear() { try { localStorage.removeItem(KEY); } catch (e) { /* ไม่มี storage */ } },
  };
  window.RSM_API = API;

  // ---------------------------------------------------------------- หน้าล็อกอิน
  let shown = false;
  function showLogin(message) {
    if (shown) return; shown = true;
    const css = `#rsmLogin{position:fixed;inset:0;z-index:99999;display:grid;place-items:center;background:#000;font-family:'IBM Plex Sans Thai','Plus Jakarta Sans',system-ui,sans-serif;color:#f5f5f7}
#rsmLogin form{width:min(360px,90vw);background:#1c1c1e;border:1px solid #2c2c2e;border-radius:20px;padding:28px 26px;box-shadow:0 20px 60px rgba(0,0,0,.5)}
#rsmLogin h1{font-size:20px;margin:0 0 4px}#rsmLogin p{margin:0 0 18px;color:#98989d;font-size:13px}
#rsmLogin input{width:100%;box-sizing:border-box;font:inherit;font-size:15px;padding:12px 14px;border-radius:12px;border:1px solid #3a3a3c;background:#000;color:#f5f5f7;outline:none}
#rsmLogin input:focus{border-color:#0a84ff}
#rsmLogin button{margin-top:14px;width:100%;font:inherit;font-size:15px;font-weight:600;padding:12px;border:0;border-radius:12px;background:#0a84ff;color:#fff;cursor:pointer}
#rsmLogin button:disabled{opacity:.6}#rsmLogin .err{color:#ff6961;font-size:13px;margin-top:10px;min-height:18px}`;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const box = document.createElement('div'); box.id = 'rsmLogin';
    box.innerHTML = `<form autocomplete="on"><h1>RSM Network</h1><p>ใส่รหัสผ่านแดชบอร์ดเพื่อดูข้อมูล</p>
      <input type="password" name="password" autocomplete="current-password" placeholder="รหัสผ่าน" required autofocus>
      <button type="submit">เข้าสู่ระบบ</button><div class="err"></div></form>`;
    const mount = () => { document.body.appendChild(box); box.querySelector('input').focus(); };
    if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
    const form = box.querySelector('form'); const err = box.querySelector('.err');
    if (message) err.textContent = message;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button'); btn.disabled = true; err.textContent = '';
      try {
        const r = await origFetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: form.password.value }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d.token) { err.textContent = d.error || 'เข้าสู่ระบบไม่สำเร็จ'; btn.disabled = false; return; }
        store.set({ token: d.token, exp: d.exp });
        location.reload();
      } catch (ex) { err.textContent = 'ติดต่อเซิร์ฟเวอร์ไม่ได้'; btn.disabled = false; }
    });
  }

  // ---------------------------------------------------------------- เปลี่ยนปลายทางของ fetch
  const origFetch = window.fetch.bind(window);
  function target(url) {
    if (typeof url !== 'string') return null;
    const path = url.replace(/^https?:\/\/[^/]+/, '').replace(/^\/rsm-network-dashboard/, '');
    const base = path.split('?')[0];
    if (CONFIG[base]) return `${API}/config?name=${CONFIG[base]}`;
    if (base.startsWith('/api/')) return API + path.slice(4);
    return null;
  }
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const to = target(url);
    if (!to) return origFetch(input, init);
    const token = store.get();
    if (!token) { showLogin(); return new Response(JSON.stringify({ error: 'login required' }), { status: 401, headers: { 'Content-Type': 'application/json' } }); }
    const headers = new Headers((init && init.headers) || (typeof input !== 'string' && input.headers) || {});
    headers.set('Authorization', `Bearer ${token}`);
    const res = await origFetch(to, { ...(init || {}), headers, cache: 'no-store' });
    if (res.status === 401) { store.clear(); showLogin('หมดเวลาการเข้าสู่ระบบ กรุณาใส่รหัสผ่านใหม่'); }
    return res;
  };
  window.RSM_logout = () => { store.clear(); location.reload(); };

  if (!store.get()) showLogin();
})();
