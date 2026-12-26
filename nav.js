/* nav.js — เมนูสามขีด (☰) มุมซ้ายบน แยกแดชบอร์ดเป็นหลายหน้า (ไฟล์เสริม Project Infar)
   - ไม่แก้ app.js: ซ่อน/แสดงการ์ดเดิมตามหน้าที่เลือก และใช้แท็บเดิม (#tabLive / #tabReport) สลับมุมมอง
   - จำหน้าไว้ใน URL (#devices ฯลฯ) กดย้อนกลับของเบราว์เซอร์ได้ รีเฟรชแล้วอยู่หน้าเดิม */
(() => {
  'use strict';
  const ICON = {
    overview: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="13" y="10" width="8" height="11" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/>',
    devices: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c.8-3.5 3.2-5 6-5s5.2 1.5 6 5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 15c1.6.6 2.6 2.2 3 5"/>',
    nonwork: '<rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M11 18h2"/>',
    kinds: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    blocked: '<circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/>',
    external: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5z"/>',
    report: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 13h6M10 17h6"/>',
  };
  // [id, ชื่อในเมนู, คำอธิบายใต้หัวข้อ, ตัวเลือกการ์ดที่แสดง]
  const PAGES = [
    ['overview', 'ภาพรวมวันนี้', 'ยอดรวม จำนวนเครื่อง และการใช้งานรายชั่วโมง', ['.card.hero', '.kpi', '#todoCard', '.card:has(#hourChart)', '.card:has(#topServices)']],
    ['devices', 'พนักงานและอุปกรณ์', 'ทุกเครื่องที่ใช้เน็ตวันนี้ ค้นหา กรอง และคัดลอก MAC ได้', ['.card:has(#devCount)']],
    ['nonwork', 'แอปไม่เกี่ยวกับงาน', 'ใครเปิด Facebook, TikTok, Shopee ฯลฯ และบริการที่ใช้มากที่สุด', ['.card:has(#svcList)', '.card:has(#topServices)']],
    ['kinds', 'ประเภทอุปกรณ์', 'มือถือ คอมพิวเตอร์ เครื่องพิมพ์ และอุปกรณ์อื่น', ['.card:has(#kindGrid)']],
    ['blocked', 'บล็อก MAC', 'เครื่องที่บล็อกใน FortiGate แล้ว และสถานะการใช้เน็ต', ['#blockedCard']],
    ['external', 'IP ภายนอก', 'การเชื่อมต่อจากอินเทอร์เน็ตเข้ามาที่ FortiGate', ['#extBox']],
    ['report', 'รายงานตามช่วงเวลา', 'เลือกช่วงวันและเวลา แล้วดาวน์โหลดรายงาน', []],
  ];
  const byId = Object.fromEntries(PAGES.map((p) => [p[0], p]));
  const $ = (id) => document.getElementById(id);
  let page = 'overview';

  const css = document.createElement('style');
  css.textContent = `
.tabs{display:none!important}
.navbtn{width:44px;height:44px;border-radius:14px;border:0;background:#fff;color:var(--text);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:none;box-shadow:0 0 0 1px var(--surface3) inset}
.navbtn:hover{background:var(--surface2)}
.top .brand{gap:12px}
.navmenu{position:fixed;inset:0;z-index:60;display:none}
.navmenu.open{display:block}
.navmenu .nm-back{position:absolute;inset:0;background:rgba(30,27,46,.35)}
.navmenu .nm-panel{position:absolute;top:0;left:0;bottom:0;width:min(320px,88vw);background:var(--bg);padding:20px 16px;box-sizing:border-box;display:flex;flex-direction:column;gap:4px;overflow-y:auto;animation:nmslide .18s ease-out}
@keyframes nmslide{from{transform:translateX(-16px);opacity:.6}to{transform:none;opacity:1}}
.nm-head{display:flex;align-items:center;justify-content:space-between;padding:4px 8px 18px}
.nm-head b{font-size:18px;font-weight:700}
.nm-item{display:flex;align-items:center;gap:14px;min-height:52px;padding:0 14px;border-radius:16px;border:0;background:none;color:var(--text);font:inherit;font-size:15px;text-align:left;cursor:pointer;width:100%}
.nm-item:hover{background:#fff}
.nm-item.on{background:var(--tile-ink,#1E1B2E);color:#fff}
.nm-item svg{flex:none}
.nm-item .nm-badge{margin-left:auto;font-size:12px;font-weight:600;padding:2px 9px;border-radius:999px;background:var(--surface3);color:var(--text)}
.nm-item .nm-badge.bad{background:#FF8A8A;color:#3A0B0B}
.nm-item.on .nm-badge{background:rgba(255,255,255,.18);color:#fff}
.nm-sep{height:1px;background:var(--line);margin:8px 10px}
.nm-foot{margin-top:auto;padding:14px 10px 4px;font-size:12px;color:var(--faint);line-height:1.6}
.page-title{margin:0 0 20px}
.page-title h1{margin:0;font-size:clamp(26px,3.4vw,38px);font-weight:700;letter-spacing:-.02em;line-height:1.2}
.page-title p{margin:6px 0 0;color:var(--muted);font-size:15px}
.nav-off{display:none!important}
.nav-empty{grid-column:1/-1}
@media (prefers-reduced-motion:reduce){.navmenu .nm-panel{animation:none}}`;
  document.head.appendChild(css);

  const svg = (k) => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;

  function build() {
    const brand = document.querySelector('.top .brand');
    if (!brand || $('navBtn')) return;
    const btn = document.createElement('button');
    btn.id = 'navBtn'; btn.type = 'button'; btn.className = 'navbtn';
    btn.setAttribute('aria-label', 'เปิดเมนู'); btn.setAttribute('aria-controls', 'navMenu'); btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
    brand.insertBefore(btn, brand.firstChild);

    const menu = document.createElement('div');
    menu.id = 'navMenu'; menu.className = 'navmenu'; menu.setAttribute('aria-hidden', 'true');
    menu.innerHTML = `<div class="nm-back" data-nm-close="1"></div>
      <nav class="nm-panel" aria-label="เมนูหลัก">
        <div class="nm-head"><b>เมนู</b><button type="button" class="close" data-nm-close="1" aria-label="ปิดเมนู">✕</button></div>
        ${PAGES.map(([id, label]) => `${id === 'report' ? '<div class="nm-sep"></div>' : ''}<button type="button" class="nm-item" data-page="${id}">${svg(id)}<span>${label}</span><span class="nm-badge hidden" data-badge="${id}"></span></button>`).join('')}
        <div class="nm-foot">RSM Network · ข้อมูลจาก FortiGate ผ่าน Fastvue Syslog</div>
      </nav>`;
    document.body.appendChild(menu);

    const title = document.createElement('section');
    title.id = 'pageTitle'; title.className = 'page-title nav-off';
    title.innerHTML = '<h1></h1><p></p>';
    const hero = document.querySelector('.hero-title');
    if (hero) hero.insertAdjacentElement('afterend', title);

    btn.addEventListener('click', () => toggle(true));
    menu.addEventListener('click', (e) => {
      if (e.target.closest('[data-nm-close]')) { toggle(false); return; }
      const it = e.target.closest('[data-page]');
      if (it) { go(it.dataset.page); toggle(false); }
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.classList.contains('open')) toggle(false); });
  }

  function toggle(open) {
    const menu = $('navMenu'); const btn = $('navBtn');
    if (!menu) return;
    menu.classList.toggle('open', open);
    menu.setAttribute('aria-hidden', open ? 'false' : 'true');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) { const cur = menu.querySelector('.nm-item.on') || menu.querySelector('.nm-item'); if (cur) cur.focus(); } else btn.focus();
  }

  function apply() {
    const p = byId[page] || byId.overview;
    const isReport = p[0] === 'report';
    // สลับมุมมองด้วยแท็บเดิม (app.js จัดการโหลดข้อมูลเอง)
    const tab = $(isReport ? 'tabReport' : 'tabLive');
    if (tab && !tab.classList.contains('on')) tab.click();
    const bento = document.querySelector('#viewLive .bento');
    if (bento) {
      const show = new Set();
      p[3].forEach((sel) => bento.querySelectorAll(':scope > ' + sel).forEach((el) => show.add(el)));
      [...bento.children].forEach((el) => { if (!el.classList.contains('nav-empty')) el.classList.toggle('nav-off', !isReport && !show.has(el)); });
      let empty = bento.querySelector('.nav-empty');
      const visible = [...show].some((el) => !el.classList.contains('hidden'));
      if (!isReport && p[0] !== 'overview' && !visible) {
        if (!empty) { empty = document.createElement('div'); empty.className = 'card nav-empty empty'; bento.appendChild(empty); }
        empty.textContent = p[0] === 'blocked' ? 'ยังไม่มีเครื่องที่บล็อก MAC ในวันนี้' : p[0] === 'external' ? 'วันนี้ไม่มี IP ภายนอกติดต่อเข้ามา' : 'ยังไม่มีข้อมูล';
        empty.classList.remove('nav-off');
      } else if (empty) empty.classList.add('nav-off');
    }
    const hero = document.querySelector('.hero-title');
    if (hero) hero.classList.toggle('nav-off', p[0] !== 'overview');
    const t = $('pageTitle');
    if (t) {
      t.classList.toggle('nav-off', p[0] === 'overview');
      t.querySelector('h1').textContent = p[1];
      t.querySelector('p').textContent = p[2];
    }
    document.querySelectorAll('#navMenu .nm-item').forEach((b) => {
      const on = b.dataset.page === p[0];
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    document.title = `${p[1]} — RSM Network`;
  }

  function go(id, push = true) {
    page = byId[id] ? id : 'overview';
    if (push && location.hash.slice(1) !== page) history.pushState(null, '', page === 'overview' ? location.pathname + location.search : '#' + page);
    apply();
    window.scrollTo(0, 0);
  }

  function badges(snap) {
    const set = (id, text, bad) => {
      const el = document.querySelector(`#navMenu [data-badge="${id}"]`);
      if (!el) return;
      el.textContent = text || '';
      el.classList.toggle('hidden', !text);
      el.classList.toggle('bad', Boolean(bad));
    };
    const devs = (snap.devices || []).filter((d) => d.internal !== false && d.mac);
    set('devices', devs.length ? String(devs.length) : '');
    const bl = Array.isArray(snap.blockedMacs) ? snap.blockedMacs : [];
    const active = window.rsmBlockState ? bl.filter((b) => window.rsmBlockState(b, b.last_seen, snap.lastUpdated).active).length : 0;
    set('blocked', active ? `ยังใช้เน็ต ${active}` : (bl.length ? String(bl.length) : ''), active > 0);
    const nwChip = document.querySelector('#chips [data-filter="nonwork"] .n');
    set('nonwork', nwChip && nwChip.textContent.trim() !== '0' ? nwChip.textContent.trim() : '');
  }

  window.rsmNav = { go: (id) => go(id) };
  function start() {
    build();
    page = byId[location.hash.slice(1)] ? location.hash.slice(1) : 'overview';
    apply();
    window.addEventListener('popstate', () => go(byId[location.hash.slice(1)] ? location.hash.slice(1) : 'overview', false));
    // การ์ดบางใบ (บล็อก MAC, IP ภายนอก) ถูกสร้าง/ซ่อนทีหลัง → จัดใหม่ทุกครั้งที่ข้อมูลมา
    window.addEventListener('rsm:snap', (e) => setTimeout(() => { apply(); badges(e.detail || {}); }, 80));
    const bento = document.querySelector('#viewLive .bento');
    if (bento) new MutationObserver(() => apply()).observe(bento, { childList: true });
    // ใครกดแท็บเดิม (เช่นจากโค้ดอื่น) → ให้เมนูตามด้วย
    const tr = $('tabReport'); const tl = $('tabLive');
    if (tr) tr.addEventListener('click', () => { if (page !== 'report') { page = 'report'; apply(); } });
    if (tl) tl.addEventListener('click', () => { if (page === 'report') { page = 'overview'; apply(); } });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
