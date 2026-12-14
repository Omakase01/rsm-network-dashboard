/* RSM Network — ประเภทอุปกรณ์ (มือถือ / Windows / Mac / เครื่องพิมพ์ / อื่น ๆ)
   อ่านข้อมูลชุดเดียวกับที่ app.js โหลด (ดักผลของ fetch) แล้ววาดการ์ด "ประเภทอุปกรณ์",
   ใส่ป้ายประเภทในตาราง และเปิดรายชื่อเครื่องแยกตามประเภท
   ชนิดเครื่องมาจาก FortiGate Device Detection (osname/devtype/srcfamily) ที่ Agent v3.2 ส่งมาเป็น device_info
   ถ้าไม่มี จะคาดจากชื่อเครื่อง หรือ MAC สุ่ม (มือถือรุ่นใหม่ใช้ MAC สุ่ม) และติดป้าย "(คาดว่า)"
   ชื่อรุ่นของอุปกรณ์ที่รู้จัก (เช่น เครื่องพิมพ์) ตั้งได้ใน /known-devices.json จับคู่ด้วย MAC */
(() => {
  'use strict';
  const R = { live: null, report: null, owners: {}, known: {}, open: false };
  const $ = (id) => document.getElementById(id);
  const fmtN = new Intl.NumberFormat('th-TH');
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const bytes = (v) => {
    let x = Math.max(0, num(v));
    if (x < 1024) return `${fmtN.format(x)} B`;
    const u = ['KB', 'MB', 'GB', 'TB']; let i = -1;
    do { x /= 1024; i++; } while (x >= 1024 && i < u.length - 1);
    return `${x.toLocaleString('en-US', { maximumFractionDigits: x < 10 ? 2 : 1 })} ${u[i]}`;
  };
  const normMac = (v) => { const h = String(v ?? '').replace(/[^0-9a-f]/gi, '').toLowerCase(); return h.length === 12 ? h.match(/../g).join(':') : ''; };
  const isRandomMac = (mac) => { const m = normMac(mac); return m ? (parseInt(m.slice(0, 2), 16) & 2) === 2 : false; };
  const isPrivateIp = (ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(String(ip || ''));
  const isInternal = (d) => d.internal === true || (d.internal !== false && (Boolean(d.mac) || (d.ips || []).some(isPrivateIp)));

  // ------------------------------------------------------------ classify
  const KINDS = [
    ['mobile', 'มือถือ / แท็บเล็ต'], ['windows', 'Windows'], ['mac', 'Mac'], ['printer', 'เครื่องพิมพ์'],
    ['other', 'เซิร์ฟเวอร์ / เครือข่าย'], ['unknown', 'ไม่ทราบประเภท'],
  ];
  const LABEL = Object.fromEntries(KINDS);
  const SHORT = { mobile: 'มือถือ', windows: 'Windows', mac: 'Mac', printer: 'เครื่องพิมพ์', other: 'อุปกรณ์อื่น', unknown: 'ไม่ทราบ' };
  const PRINTER_HOST = /(^|\s)(hp[0-9a-f]{6}\b|brw[0-9a-f]{6}|brn[0-9a-f]{6}|npi[0-9a-f]{6}|epson|canon|kyocera|ricoh|xerox|lexmark)/;
  const MOBILE_HOST = /(^|[\s_-])(android|iphone|ipad|galaxy|oppo|vivo|redmi|xiaomi|huawei|realme|pixel|samsung|v\d{4})/;
  const knownOf = (d) => R.known[normMac(d.mac)] || null;
  const hasOwner = (d) => { const o = R.owners[normMac(d.mac)] || {}; return Boolean(d.owner_name || d.employee_id || o.owner_name || o.employee_id); };
  function kindOf(d) {
    const fp = d.device_info || d.fp || {};
    const kn = knownOf(d);
    if (kn && LABEL[kn.kind]) return { kind: kn.kind, guess: false, os: fp.osname || '', model: kn.name || '', type: fp.devtype || '', family: fp.srcfamily || '', vendor: fp.srchwvendor || '', ver: fp.srcswversion || '' };
    const os = String(fp.osname || '').toLowerCase();
    const dt = String(fp.devtype || '').toLowerCase();
    const fam = String(fp.srcfamily || '').toLowerCase();
    const host = (d.hostnames || d.hosts || []).join(' ').toLowerCase();
    let kind = 'unknown'; let guess = false; let osName = fp.osname || '';
    if (/printer/.test(`${dt} ${fam}`)) kind = 'printer';
    else if (/server|network|nas|router|switch|camera|virtual|airport|access point/.test(`${dt} ${fam}`)) kind = 'other';
    else if (/android|ios|ipados/.test(os) || /phone|tablet|mobile/.test(dt) || /iphone|ipad|galaxy/.test(fam)) kind = 'mobile';
    else if (/windows/.test(os)) kind = 'windows';
    else if (/mac ?os|os ?x/.test(os)) kind = 'mac';
    else if (/linux|debian|ubuntu|centos|chrome/.test(os)) kind = 'other';
    else if (PRINTER_HOST.test(host)) { kind = 'printer'; guess = true; }
    else if (MOBILE_HOST.test(host)) { kind = 'mobile'; guess = true; }
    else if (/(^|\s)(laptop|desktop)-/.test(host)) { kind = 'windows'; guess = true; }
    else if (isRandomMac(d.mac)) { kind = 'mobile'; guess = true; }
    let src = '';
    // เครื่องที่มีในทะเบียน PC Inventory (มีชื่อเจ้าของ / รหัสพนักงาน) เป็นคอม Windows ทั้งหมด
    if ((kind === 'unknown' || (kind === 'mobile' && guess)) && hasOwner(d)) { kind = 'windows'; guess = false; src = 'ทะเบียนเครื่อง (PC Inventory)'; if (!osName) osName = 'Windows'; }
    if (kind === 'mobile' && !osName) osName = /iphone|ipad/.test(host) ? 'iOS' : (MOBILE_HOST.test(host) ? 'Android' : '');
    return { kind, guess, src, os: osName, model: kn ? kn.name || '' : '', type: fp.devtype || '', family: fp.srcfamily || '', vendor: fp.srchwvendor || '', ver: fp.srcswversion || '' };
  }
  const kindText = (k) => `${SHORT[k.kind]}${k.kind === 'mobile' && k.os ? ` ${k.os}` : ''}${k.guess ? ' (คาดว่า)' : ''}`;
  const kindDetail = (k) => [k.model, k.os, k.ver, k.type, k.family, k.vendor, k.src ? `จาก${k.src}` : ''].filter(Boolean).join(' · ');
  const tagHtml = (d) => {
    const k = kindOf(d);
    return `<span class="tag kd k-${k.kind}" data-kd="1" title="${esc(kindDetail(k) || (k.guess ? 'คาดจากชื่อเครื่อง / MAC สุ่ม' : ''))}">${esc(kindText(k))}</span>`;
  };
  const ICON = {
    mobile: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    windows: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    mac: '<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9H4z"/><path d="M2 18h20"/>',
    printer: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
    other: '<rect x="3" y="4" width="18" height="6" rx="1.5"/><rect x="3" y="14" width="18" height="6" rx="1.5"/><path d="M7 7h.01M7 17h.01"/>',
    unknown: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01"/>',
  };

  // ------------------------------------------------------------ data (ผลเดียวกับที่ app.js ได้)
  const internalDevices = () => (R.live ? R.live.devices.filter(isInternal) : []);
  const keyOf = (d) => d.tracking_key || d.mac;
  function whoOf(d) {
    const o = R.owners[normMac(d.mac)] || {};
    const name = d.owner_name || o.owner_name || '';
    const id = d.employee_id || o.employee_id || '';
    const host = (d.hostnames || []).find((h) => !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(h)) || '';
    const kn = knownOf(d);
    return { name, id, host, title: name || (kn && kn.name) || host || (isRandomMac(d.mac) ? 'ผู้ใช้งานไม่ระบุชื่อ (มือถือ)' : 'ไม่ทราบชื่อเครื่อง') };
  }
  const origFetch = window.fetch.bind(window);
  // ลดการดึง /api/live: หน้าเว็บ (app.js) ถามทุก 10 วินาที แต่ข้อมูลก้อนละ ~1.5 MB
  // จึงดึงจริงไม่เกินทุก 60 วินาที (กดปุ่มรีเฟรชหรือเปลี่ยนวันที่ = ดึงทันที) เพื่อไม่ให้เกินโควตาของที่เก็บข้อมูล
  const LIVE_MIN_MS = 60000;
  let liveCache = null; let forceLive = false;
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const isLive = /^\/api\/live\b/.test(url);
    if (isLive && !forceLive && liveCache && liveCache.url === url && Date.now() - liveCache.at < LIVE_MIN_MS) {
      return new Response(liveCache.text, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
    }
    if (isLive) forceLive = false;
    const res = await origFetch(input, init);
    try {
      if (res.ok && /^\/api\/(live|usage|owners)\b/.test(url)) {
        res.clone().text().then((t) => {
          const d = JSON.parse(t);
          if (isLive && d && Array.isArray(d.devices)) { liveCache = { url, at: Date.now(), text: t }; R.live = d; setTimeout(refresh, 0); }
          else if (/^\/api\/usage\b/.test(url) && d && Array.isArray(d.people)) { R.report = d; setTimeout(tagRows, 0); }
          else if (/^\/api\/owners\b/.test(url) && d && d.owners) {
            const o = {}; Object.entries(d.owners).forEach(([m, v]) => { const k = normMac(m); if (k && v) o[k] = v; }); R.owners = o;
            document.querySelectorAll('[data-kd]').forEach((el) => el.remove()); setTimeout(refresh, 0);
          }
        }).catch(() => {});
      }
    } catch (e) { /* ไม่กระทบการทำงานของหน้า */ }
    return res;
  };

  // ------------------------------------------------------------ การ์ดประเภทอุปกรณ์
  function renderCard() {
    const grid = $('kindGrid'); if (!grid || !R.live) return;
    const list = internalDevices();
    const g = Object.fromEntries(KINDS.map(([k]) => [k, { n: 0, guess: 0, os: {} }]));
    list.forEach((d) => { const k = kindOf(d); const x = g[k.kind]; x.n++; if (k.guess) x.guess++; if (k.os) x.os[k.os] = (x.os[k.os] || 0) + 1; });
    grid.innerHTML = KINDS.map(([k, label]) => {
      const x = g[k];
      const sub = k === 'mobile' ? Object.entries(x.os).sort((a, b) => b[1] - a[1]).map(([o, c]) => `${o} ${fmtN.format(c)}`).join(' · ') : '';
      const note = x.guess ? `<small class="faint">คาดจากชื่อเครื่อง / MAC สุ่ม ${fmtN.format(x.guess)}</small>` : '';
      return `<button type="button" class="kcard k-${k}" data-kind="${k}" ${x.n ? '' : 'disabled'}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>
        <b>${fmtN.format(x.n)}</b><span>${label}</span><small>${esc(sub) || '&nbsp;'}</small>${note}</button>`;
    }).join('');
    const total = list.length || 1;
    $('kindBar').innerHTML = KINDS.filter(([k]) => g[k].n).map(([k, label]) => `<i class="k-${k}" style="width:${(g[k].n / total * 100).toFixed(2)}%" title="${esc(label)} ${fmtN.format(g[k].n)}"></i>`).join('');
    $('kindNote').textContent = `${fmtN.format(list.length)} เครื่อง · จาก FortiGate Device Detection · คลิกเพื่อดูรายชื่อ`;
  }

  // ------------------------------------------------------------ รายชื่อเครื่องตามประเภท (ใช้ลิ้นชักเดียวกับหน้า)
  function openKind(kind) {
    const list = internalDevices().filter((d) => kindOf(d).kind === kind).sort((a, b) => num(b.bytes) - num(a.bytes));
    $('dTitle').textContent = `${LABEL[kind]} ${fmtN.format(list.length)} เครื่อง`;
    $('dSub').textContent = R.live ? `ข้อมูลวันที่ ${R.live.date} · เรียงตามปริมาณใช้งาน` : '';
    $('dTags').innerHTML = '';
    $('dBody').innerHTML = `<div class="card"><div class="table-wrap"><table><thead><tr><th>ผู้ใช้ / ชื่อเครื่อง</th><th>ระบบ / รุ่น</th><th>IP / MAC</th><th class="num">ใช้งาน</th><th class="num">ล่าสุด</th></tr></thead><tbody>
      ${list.map((d) => { const w = whoOf(d); const k = kindOf(d); return `<tr class="click" data-kdev="${esc(keyOf(d))}"><td><div class="who"><b class="${w.name ? '' : 'unk'}">${esc(w.title)}</b><span class="small muted">${w.id ? `<span class="tag id">${esc(w.id)}</span>` : ''}${w.name && w.host ? esc(w.host) : ''}</span></div></td><td class="small">${tagHtml(d)}<div class="muted">${esc(kindDetail(k) || (k.guess ? 'คาดจากชื่อเครื่อง / MAC สุ่ม' : '—'))}</div></td><td><div class="mono">${esc((d.ips || [])[0] || '—')}</div><div class="mono faint">${esc(d.mac || '')}</div></td><td class="num"><b>${bytes(d.bytes)}</b></td><td class="num small">${esc(String(d.last_seen || '').slice(11, 16) || '—')}</td></tr>`; }).join('') || '<tr><td colspan="5" class="empty">ไม่มีเครื่องประเภทนี้</td></tr>'}
      </tbody></table></div><p class="small faint" style="margin:10px 0 0">คลิกแถวเพื่อดูเว็บไซต์ของเครื่องนั้น · ประเภทมาจาก FortiGate Device Detection, ทะเบียนเครื่อง (PC Inventory) หรือ known-devices.json ถ้าไม่มีจะคาดจากชื่อเครื่องหรือ MAC สุ่ม</p></div>`;
    $('drawer').classList.add('open'); $('drawer').setAttribute('aria-hidden', 'false'); document.body.style.overflow = 'hidden';
    R.open = true;
  }
  function closeKind() { const b = document.querySelector('#drawer [data-close]'); if (b) b.click(); R.open = false; }
  function openDeviceViaApp(key) {
    // ให้ app.js เปิดรายละเอียดเครื่อง ผ่านตัวจัดการคลิกของรายการบริการ
    R.open = false;
    const host = $('svcList'); if (!host) return;
    const s = document.createElement('span'); s.dataset.dev = key; s.hidden = true;
    host.appendChild(s); s.click(); s.remove();
  }

  // ------------------------------------------------------------ ป้ายประเภทในตาราง / ลิ้นชัก
  function findLive(key) { return R.live ? R.live.devices.find((d) => keyOf(d) === key) : null; }
  function findPerson(key) { return R.report ? R.report.people.find((p) => p.tracking_key === key) : null; }
  function tagRows() {
    document.querySelectorAll('#devRows tr[data-key]').forEach((tr) => {
      if (tr.querySelector('[data-kd]')) return;
      const d = findLive(tr.dataset.key); const td = tr.children[3]; if (!d || !td) return;
      const dash = td.querySelector('.faint.small'); if (dash && dash.textContent.trim() === '—') dash.remove();
      td.insertAdjacentHTML('afterbegin', tagHtml(d));
      addModel(tr, d);
    });
    document.querySelectorAll('#reportRows tr[data-person]').forEach((tr) => {
      if (tr.querySelector('[data-kd]')) return;
      const p = findPerson(tr.dataset.person); const sub = tr.querySelector('.who .small'); if (!p || !sub) return;
      sub.insertAdjacentHTML('afterbegin', tagHtml(p));
      addModel(tr, p);
    });
  }
  function addModel(tr, d) {
    const kn = knownOf(d); const sub = tr.querySelector('.who .small');
    if (!kn || !kn.name || !sub || sub.querySelector('[data-km]')) return;
    sub.insertAdjacentHTML('afterbegin', `<span data-km="1" style="color:#d1d1d6">${esc(kn.name)}</span> `);
  }
  async function loadKnown() {
    try {
      const r = await origFetch('/known-devices.json', { cache: 'no-store' });
      if (!r.ok) return;
      const j = await r.json(); const out = {};
      Object.entries((j && j.devices) || {}).forEach(([m, v]) => {
        const k = normMac(m); if (!k || !v) return;
        out[k] = typeof v === 'string' ? { name: v } : { name: String(v.name || ''), kind: String(v.kind || '') };
      });
      R.known = out;
      document.querySelectorAll('[data-kd],[data-km]').forEach((el) => el.remove());
      refresh();
    } catch (e) { /* ไม่มีไฟล์ก็ทำงานต่อได้ */ }
  }
  function tagDrawer() {
    if (R.open) return;
    const tags = $('dTags'); if (!tags || tags.querySelector('[data-kd]')) return;
    const m = /([0-9a-f]{2}(?::[0-9a-f]{2}){5})/i.exec($('dSub').textContent || ''); if (!m) return;
    const mac = normMac(m[1]);
    const d = (R.live && R.live.devices.find((x) => normMac(x.mac) === mac)) || (R.report && R.report.people.find((x) => normMac(x.mac) === mac));
    if (!d) return;
    tags.insertAdjacentHTML('afterbegin', tagHtml(d));
    const k = kindOf(d); const det = kindDetail(k);
    if (det && !$('dSub').textContent.includes(det)) $('dSub').textContent += ` · ${det}`;
  }
  function refresh() { renderCard(); tagRows(); }

  function init() {
    const obs = new MutationObserver(() => { tagRows(); });
    ['devRows', 'reportRows'].forEach((id) => $(id) && obs.observe($(id), { childList: true }));
    if ($('dTags')) new MutationObserver(() => tagDrawer()).observe($('dTags'), { childList: true });
    if ($('kindGrid')) $('kindGrid').addEventListener('click', (e) => { const b = e.target.closest('[data-kind]'); if (b) openKind(b.dataset.kind); });
    $('drawer').addEventListener('click', (e) => {
      if (!R.open) return;
      if (e.target.closest('[data-close]')) { R.open = false; return; }
      const tr = e.target.closest('[data-kdev]'); if (tr) openDeviceViaApp(tr.dataset.kdev);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && R.open) closeKind(); });
    if ($('refreshBtn')) $('refreshBtn').addEventListener('click', () => { forceLive = true; }, true);
    loadKnown();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
