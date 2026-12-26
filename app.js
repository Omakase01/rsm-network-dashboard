(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const S = {
    view: 'live', snap: null, devices: [], owners: {}, filter: 'all', loading: false, limit: 20,
    report: null, reportFilter: 'all', drawer: null, siteMode: 'group',
  };
  const ipInfo = new Map();
  const fmtN = new Intl.NumberFormat('th-TH');
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const MB = 1048576;
  const bytes = (v) => {
    let x = Math.max(0, n(v));
    if (x < 1024) return `${fmtN.format(x)} B`;
    const u = ['KB', 'MB', 'GB', 'TB']; let i = -1;
    do { x /= 1024; i++; } while (x >= 1024 && i < u.length - 1);
    return `${x.toLocaleString('en-US', { maximumFractionDigits: x < 10 ? 2 : 1 })} ${u[i]}`;
  };
  const bkkDate = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const parseLocal = (s) => { const d = new Date(String(s).replace(' ', 'T') + '+07:00'); return Number.isNaN(d.getTime()) ? null : d; };
  const hhmm = (s) => String(s || '').slice(11, 16) || '—';
  const thaiDate = (iso, withYear = true) => {
    const d = new Date(`${String(iso).slice(0, 10)}T00:00:00+07:00`);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'Asia/Bangkok' });
  };
  const clock = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour12: false }); };
  const normMac = (v) => { const h = String(v ?? '').replace(/[^0-9a-f]/gi, '').toLowerCase(); return h.length === 12 ? h.match(/../g).join(':') : ''; };
  const isPrivateIp = (ip) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(String(ip || ''));
  const isRandomMac = (mac) => { const m = normMac(mac); return m ? (parseInt(m.slice(0, 2), 16) & 2) === 2 : false; };
  const isInternal = (d) => d.internal === true || (d.internal !== false && (Boolean(d.mac) || (d.ips || []).some(isPrivateIp)));
  const OFF_MIN = 5 * MB; const NW_MIN = 10 * MB; const NW_APP_MIN = 5 * MB;
  // ถือว่าใช้แอปไม่เกี่ยวกับงาน: รวมทุกแอป ≥ 10 MB หรือ แอปใดแอปหนึ่ง ≥ 5 MB
  const nwAppMax = (d) => Math.max(0, ...[...(d.nonwork_providers || []), ...(Array.isArray(d.providers) ? d.providers.filter((x) => x && x.nonwork) : [])].map((x) => n(x.bytes)));
  const isNw = (d, total = NW_MIN) => n(d.nonwork_bytes) >= total || nwAppMax(d) >= NW_APP_MIN;

  // ---------------------------------------------------------------- owners
  const ownerOf = (mac) => S.owners[normMac(mac)] || null;
  function who(d) {
    const o = ownerOf(d.mac) || {};
    const name = d.owner_name || o.owner_name || '';
    const id = d.employee_id || o.employee_id || '';
    const host = (d.hostnames || []).find((h) => !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(h)) || '';
    let title = name || host;
    let unknown = !name;
    if (!title) title = isRandomMac(d.mac) ? 'ผู้ใช้งานไม่ระบุชื่อ (มือถือ)' : 'ไม่ทราบชื่อเครื่อง';
    return { name, id, host, title, unknown };
  }
  async function loadOwners() {
    try {
      const r = await fetch('/api/owners', { cache: 'no-store', credentials: 'same-origin' });
      if (!r.ok) return;
      const data = await r.json();
      const map = {};
      for (const [mac, info] of Object.entries((data && data.owners) || {})) {
        const k = normMac(mac);
        if (k && info) map[k] = { owner_name: String(info.owner_name || ''), employee_id: String(info.employee_id || '') };
      }
      S.owners = map;
      if (S.snap) renderLive();
      if (S.report) renderReport();
    } catch (e) { /* ใช้ชุดเดิม */ }
  }

  // ---------------------------------------------------------------- IP decoding
  const MATCHED = (info) => info && info.category && !['อื่น ๆ', 'ไม่ทราบ'].includes(info.category);
  function siteName(ip, fallback) {
    const info = ipInfo.get(ip);
    if (info && typeof info === 'object') {
      if (MATCHED(info)) return { name: info.provider || info.domain || ip, sub: info.ptr || info.org || '', category: info.category, nonwork: !!info.nonwork, known: true };
      return { name: info.domain || info.org || fallback || ip, sub: info.ptr ? `${info.ptr}${info.org ? ' · ' + info.org : ''}` : (info.org ? `เจ้าของ IP: ${info.org}` : ''), category: info.category || 'อื่น ๆ', nonwork: !!info.nonwork, known: true };
    }
    return { name: fallback || ip, sub: '', category: '', nonwork: false, known: false };
  }
  async function decodeIps(list, cap = 240) {
    const need = [...new Set(list)].filter((ip) => ip && /^\d+\.\d+\.\d+\.\d+$/.test(ip) && !ipInfo.has(ip));
    if (!need.length) return false;
    const pending = [];
    for (let i = 0; i < need.length && i < cap; i += 60) {
      const batch = need.slice(i, i + 60);
      batch.forEach((ip) => ipInfo.set(ip, 'pending'));
      pending.push(fetch(`/api/ip-info?ips=${batch.join(',')}`, { cache: 'no-store', credentials: 'same-origin' })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => { batch.forEach((ip) => ipInfo.set(ip, (data && data.results && data.results[ip]) || { ip, category: 'ไม่ทราบ' })); })
        .catch(() => batch.forEach((ip) => ipInfo.delete(ip))));
    }
    await Promise.all(pending);
    return true;
  }

  // ---------------------------------------------------------------- live data
  async function poll() {
    if (S.loading || document.hidden) return;
    S.loading = true;
    try {
      const date = $('dateInput').value || bkkDate();
      const r = await fetch(`/api/live?date=${encodeURIComponent(date)}`, { cache: 'no-store', credentials: 'same-origin' });
      if (r.status === 404) throw new Error(`ยังไม่มีข้อมูลของวันที่ ${thaiDate(date)} (เครื่อง Fastvue อาจยังไม่เปิด หรือ Agent ยังไม่ได้ส่งข้อมูล)`);
      if (!r.ok) throw new Error(`โหลดข้อมูลไม่สำเร็จ (HTTP ${r.status})`);
      const snap = await r.json();
      if (!snap || !Array.isArray(snap.devices)) throw new Error('รูปแบบข้อมูลไม่ถูกต้อง');
      S.snap = snap;
      S.devices = snap.devices;
      try { window.dispatchEvent(new CustomEvent('rsm:snap', { detail: snap })); } catch (_) { /* ไฟล์เสริม (blocked.js) */ }
      const fresh = date === bkkDate() && Date.now() - new Date(snap.lastUpdated).getTime() < 3 * 60 * 1000;
      setStatus(fresh ? 'on' : '', fresh ? 'LIVE' : (date === bkkDate() ? 'ข้อมูลไม่อัปเดต' : 'ข้อมูลย้อนหลัง'), `อัปเดต ${clock(snap.lastUpdated)}`);
      $('liveNotice').classList.add('hidden');
      renderLive();
      decodeTop();
    } catch (e) {
      setStatus('err', 'มีปัญหา', '');
      $('liveNotice').textContent = e.message || 'โหลดข้อมูลไม่สำเร็จ';
      $('liveNotice').classList.remove('hidden');
    } finally {
      S.loading = false;
    }
  }
  function setStatus(cls, text, sub) {
    $('liveDot').className = 'dot ' + cls;
    $('liveText').textContent = text;
    $('updatedAt').textContent = sub;
  }

  const workCfg = () => {
    const w = (S.snap && S.snap.workHours) || {};
    return { days: w.days || [0, 1, 2, 3, 4, 5], start: parseInt(w.start || '08', 10), end: parseInt(w.end || '17', 10), names: w.dayNames || ['จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'] };
  };
  const isWorkHour = (dateIso, hour, cfg = workCfg()) => {
    // วันในสัปดาห์ของ "วันที่" ตรง ๆ (จ=0 … อา=6) — เดิมแปลงเป็นเวลาไทยแล้วอ่านแบบ UTC ทำให้เลื่อนไป 1 วัน
    const [y, m, dd] = String(dateIso).slice(0, 10).split('-').map(Number);
    const wd = (new Date(Date.UTC(y, m - 1, dd)).getUTCDay() + 6) % 7;
    return cfg.days.includes(wd) && hour >= cfg.start && hour < cfg.end;
  };
  function lastSeenInfo(d) {
    const t = parseLocal(d.last_seen);
    if (!t || !S.snap) return { text: '—', online: false };
    const ref = new Date(S.snap.lastUpdated);
    const mins = Math.round((ref - t) / 60000);
    const today = String(S.snap.date) === bkkDate();
    if (!today) return { text: hhmm(d.last_seen), online: false };
    if (mins <= 1) return { text: 'เมื่อสักครู่', online: true };
    if (mins < 60) return { text: `${mins} นาทีที่แล้ว`, online: mins <= 10 };
    return { text: hhmm(d.last_seen) + ' น.', online: false };
  }
  const hasV3 = () => Boolean(S.snap && S.snap.offHoursBytes != null);

  function renderLive() {
    const s = S.snap; if (!s) return;
    const internal = S.devices.filter(isInternal);
    S.sessBase = sessionBaseline(internal);
    const external = S.devices.filter((d) => !isInternal(d));
    const online = internal.filter((d) => lastSeenInfo(d).online).length;
    const withMac = internal.filter((d) => d.mac);
    const named = withMac.filter((d) => who(d).name).length;
    const random = withMac.filter((d) => isRandomMac(d.mac) && !who(d).name).length;
    $('kDevices').textContent = fmtN.format(internal.length);
    $('kDevicesSub').textContent = String(s.date) === bkkDate() ? `ออนไลน์ตอนนี้ ${fmtN.format(online)} เครื่อง` : thaiDate(s.date);
    $('kOwners').textContent = `${fmtN.format(named)} / ${fmtN.format(withMac.length)}`;
    $('kOwnersBar').style.width = `${withMac.length ? (named / withMac.length * 100).toFixed(1) : 0}%`;
    $('kOwnersSub').textContent = random ? `${fmtN.format(random)} เครื่องใช้ MAC สุ่ม (จับคู่ชื่อไม่ได้)` : 'เติมข้อมูลในชีต Inventory เพื่อให้ครบ';
    $('kBytes').textContent = bytes(s.bytes);
    $('kBytesSub').textContent = `ช่วงที่มี log ${String(s.start || '').slice(0, 5)}–${String(s.end || '').slice(0, 5)} น.`;
    $('rangeText').textContent = `ข้อมูล ${thaiDate(s.date)} · ${fmtN.format(n(s.sessionCount))} sessions`;
    if (hasV3()) {
      $('kOff').textContent = `${bytes(s.offHoursBytes)} / ${bytes(s.nonWorkBytes)}`;
      const offN = internal.filter((d) => n(d.off_hours_bytes) >= OFF_MIN).length;
      const nwN = internal.filter((d) => isNw(d)).length;
      $('kOffSub').textContent = `นอกเวลา ${fmtN.format(offN)} เครื่อง · ไม่เกี่ยวกับงาน ${fmtN.format(nwN)} เครื่อง`;
    } else {
      $('kOff').textContent = '—';
      $('kOffSub').textContent = 'จะแสดงเมื่อติดตั้ง Agent v3 บนเครื่อง Fastvue';
    }
    renderHours();
    renderTop();
    renderServices();
    renderChips(internal);
    renderDevices(internal);
    renderExternal(external);
  }

  function renderHours() {
    const s = S.snap; const cfg = workCfg();
    const map = {}; (s.activityByHour || []).forEach((h) => { map[parseInt(String(h.hour), 10)] = n(h.bytes); });
    const max = Math.max(1, ...Object.values(map));
    let html = '';
    for (let h = 0; h < 24; h++) {
      const v = map[h] || 0;
      const work = isWorkHour(s.date, h, cfg);
      const pct = v ? Math.max(2, v / max * 100) : 0;
      html += `<div class="hcol" title="${String(h).padStart(2, '0')}:00 น. · ${bytes(v)}${work ? '' : ' (นอกเวลางาน)'}"><div class="hbar ${v ? (work ? '' : 'off') : 'zero'}" style="height:${v ? pct.toFixed(1) : 2}%"></div><div class="hlabel">${h % 3 === 0 ? String(h).padStart(2, '0') : ''}</div></div>`;
    }
    $('hourChart').innerHTML = html;
    $('hourTotal').textContent = bytes(s.bytes);
    $('workHoursText').textContent = `เวลางาน ${cfg.names.join(' ')} ${String(cfg.start).padStart(2, '0')}:00–${String(cfg.end).padStart(2, '0')}:00`;
  }

  function topServiceRows() {
    const s = S.snap;
    const apps = (s.applications || []).filter((a) => a.name && a.name !== 'ระบบภายใน');
    if (apps.length) {
      const nw = new Set(); const cat = {};
      S.devices.forEach((d) => (d.activities || []).forEach((a) => { if (a.application) { cat[a.application] = a.category; if (a.nonwork) nw.add(a.application); } }));
      return { rows: apps.slice(0, 10).map((a) => ({ name: a.name, bytes: n(a.bytes), nonwork: nw.has(a.name), hint: /ISP/.test(cat[a.name] || '') ? 'cache ของ ISP (วิดีโอ/โซเชียลบางส่วน)' : '' })), note: 'จำแนกจากเจ้าของ IP' };
    }
    const agg = new Map(); let decoded = 0;
    (s.destinations || []).slice(0, 120).forEach((d) => {
      const ip = String(d.destination || '').split(' ').pop();
      if (isPrivateIp(ip)) return;
      const site = siteName(ip, ip);
      if (site.known) decoded++;
      const key = site.name;
      const e = agg.get(key) || { name: key, bytes: 0, nonwork: site.nonwork, hint: /ISP/.test(site.category || '') ? 'cache ของ ISP (วิดีโอ/โซเชียลบางส่วน)' : '' };
      e.bytes += n(d.bytes); agg.set(key, e);
    });
    return { rows: [...agg.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 10), note: decoded ? 'ถอดชื่อจาก IP ปลายทาง' : 'กำลังถอดชื่อจาก IP…' };
  }
  function renderTop() {
    const { rows, note } = topServiceRows();
    $('topNote').textContent = note;
    $('topServices').innerHTML = rankHtml(rows);
  }
  function rankHtml(rows) {
    if (!rows.length) return '<div class="empty">ยังไม่มีข้อมูล</div>';
    const max = Math.max(1, ...rows.map((r) => r.bytes));
    return rows.map((r) => `<div class="rank-row click" data-service="${esc(r.name)}" title="คลิกเพื่อดูว่าเครื่องไหนใช้"><div class="rank-name" title="${esc(r.name)}">${esc(r.name)}${r.nonwork ? ' <span class="tag nw">ไม่เกี่ยวกับงาน</span>' : ''}${r.hint ? ` <span class="small faint">· ${esc(r.hint)}</span>` : ''}</div><div class="rank-val">${bytes(r.bytes)}</div><div class="rank-track"><i class="${r.nonwork ? 'nw' : ''}" style="width:${Math.max(1, r.bytes / max * 100).toFixed(1)}%"></i></div></div>`).join('');
  }
  async function decodeTop() {
    const s = S.snap; if (!s || (s.applications || []).length) return;
    const ips = (s.destinations || []).slice(0, 120).map((d) => String(d.destination || '').split(' ').pop()).filter((ip) => !isPrivateIp(ip));
    if (await decodeIps(ips)) renderTop();
    // Agent เก่ายังไม่มีสรุปบริการรายเครื่อง: ถอดชื่อ IP ปลายทางของทุกเครื่อง แล้วสร้างรายการ "ใครใช้อะไร"
    if (!S.devices.some((d) => Array.isArray(d.providers))) {
      const all = [];
      S.devices.filter(isInternal).forEach((d) => (d.activities || []).forEach((a) => { if (a.destination_ip && !isPrivateIp(a.destination_ip)) all.push(a.destination_ip); }));
      if (await decodeIps(all, 3000)) { renderTop(); renderServices(); }
    }
  }

  // ---------------------------------------------------------------- who uses which service
  function deviceProviders(d) {
    if (Array.isArray(d.providers)) return d.providers;
    const agg = new Map();
    (d.activities || []).forEach((a) => {
      const ip = a.destination_ip;
      if (!ip || isPrivateIp(ip)) return;
      const agentKnown = a.application && !['ไม่ทราบ', 'ระบบภายใน', 'หลายรายการ'].includes(a.application) && a.category && !['อื่น ๆ', 'ไม่ทราบ', 'หลายประเภท'].includes(a.category);
      let site = siteName(ip, a.application && a.application !== 'ไม่ทราบ' ? a.application : ip);
      if (agentKnown && !MATCHED(ipInfo.get(ip))) site = { ...site, name: a.application, category: a.category };
      const e = agg.get(site.name) || { name: site.name, category: site.category || a.category, nonwork: false, bytes: 0, sessions: 0, first_seen: a.first_seen, last_seen: a.last_seen };
      e.nonwork = e.nonwork || Boolean(a.nonwork) || site.nonwork;
      e.bytes += n(a.bytes); e.sessions += n(a.sessions);
      if (a.first_seen && a.first_seen < e.first_seen) e.first_seen = a.first_seen;
      if (a.last_seen && a.last_seen > e.last_seen) e.last_seen = a.last_seen;
      agg.set(site.name, e);
    });
    return [...agg.values()];
  }
  function serviceIndex() {
    const map = new Map();
    S.devices.filter(isInternal).forEach((d) => {
      deviceProviders(d).forEach((p) => {
        if (!p.name || p.name === 'ระบบภายใน') return;
        const e = map.get(p.name) || { name: p.name, category: p.category, nonwork: false, bytes: 0, users: [] };
        e.nonwork = e.nonwork || Boolean(p.nonwork);
        e.bytes += n(p.bytes);
        e.users.push({ key: d.tracking_key || d.mac, ref: d, bytes: n(p.bytes), sessions: n(p.sessions), first: p.first_seen, last: p.last_seen });
        map.set(p.name, e);
      });
    });
    map.forEach((e) => e.users.sort((a, b) => b.bytes - a.bytes));
    return map;
  }
  function chipLabel(d) {
    const w = who(d); const ip = (d.ips || [])[0] || '';
    if (w.name) return w.name;
    if (w.host) return `${w.host} (${ip})`;
    return `${ip}${isRandomMac(d.mac) ? ' · มือถือ' : ''}`;
  }
  function svcHtml(list, kind) {
    if (!list.length) return '';
    return list.map((e) => {
      const shown = e.users.filter((u) => u.bytes >= 100 * 1024).slice(0, 6);
      const chips = shown.map((u) => `<span class="dev-chip" data-${kind}="${esc(u.key)}" title="${esc(who(u.ref).title)} · ${esc(u.ref.mac || '')}">${esc(chipLabel(u.ref))}<b>${bytes(u.bytes)}</b></span>`).join('');
      return `<div class="svc"><div class="svc-name"><b>${esc(e.name)}</b><span>${fmtN.format(e.users.length)} เครื่อง · รวม ${bytes(e.bytes)}</span></div><div class="svc-devs">${chips || '<span class="small faint">ใช้น้อยมาก</span>'}</div><button type="button" class="btn" data-service="${esc(e.name)}">ดูทั้งหมด</button></div>`;
    }).join('');
  }
  function renderServices() {
    if (!S.snap) return;
    const idx = serviceIndex();
    const list = [...idx.values()].filter((e) => e.nonwork).sort((a, b) => b.bytes - a.bytes);
    const decoding = !S.devices.some((d) => Array.isArray(d.providers)) && [...ipInfo.values()].some((v) => v === 'pending');
    $('svcList').innerHTML = list.length ? svcHtml(list, 'dev')
      : `<div class="empty">${decoding ? '<span class="spin"></span>กำลังถอดชื่อเว็บไซต์จาก IP ของทุกเครื่อง…' : 'ยังไม่พบการใช้บริการที่ไม่เกี่ยวกับงานในข้อมูลวันนี้'}</div>`;
  }
  function openService(name) {
    const e = serviceIndex().get(name); if (!e) return;
    S.drawer = { type: 'service', key: name };
    $('dTitle').textContent = `ใครใช้ ${name}`;
    $('dSub').textContent = `${e.category || ''} · ${fmtN.format(e.users.length)} เครื่อง · รวม ${bytes(e.bytes)} · ข้อมูล ${S.snap ? thaiDate(S.snap.date) : ''}`;
    $('dTags').innerHTML = e.nonwork ? '<span class="tag nw">ไม่เกี่ยวกับงาน</span>' : '';
    $('dBody').innerHTML = `<div class="card"><div class="table-wrap"><table><thead><tr><th>ผู้ใช้</th><th>IP / MAC</th><th class="num">ปริมาณ</th><th class="num">ครั้ง</th><th class="num">ช่วงเวลา</th></tr></thead><tbody>
      ${e.users.map((u) => { const w = who(u.ref); return `<tr class="click" data-dev="${esc(u.key)}"><td><div class="who"><b class="${w.unknown ? 'unk' : ''}">${esc(w.title)}</b><span class="small muted">${w.id ? `<span class="tag id">${esc(w.id)}</span>` : ''}${w.name && w.host ? esc(w.host) : ''}</span></div></td><td><div class="mono">${esc((u.ref.ips || [])[0] || '—')}</div><div class="mono faint">${esc(u.ref.mac || '')}</div></td><td class="num"><b>${bytes(u.bytes)}</b></td><td class="num">${fmtN.format(u.sessions)}</td><td class="num small">${esc(hhmm(u.first))}–${esc(hhmm(u.last))}</td></tr>`; }).join('')}
      </tbody></table></div><p class="small faint" style="margin:10px 0 0">คลิกแถวเพื่อดูเว็บไซต์ทั้งหมดของเครื่องนั้น · จำแนกจากเจ้าของ IP ปลายทาง เป็นค่าประมาณ</p></div>`;
    openDrawer();
  }

  // report version (จาก top_providers / nonwork_providers ของแต่ละคน)
  function reportServiceIndex() {
    const map = new Map(); const r = S.report; if (!r) return map;
    r.people.forEach((p) => {
      const seen = new Set();
      [...(p.nonwork_providers || []), ...(p.top_providers || [])].forEach((pr) => {
        if (!pr.name || seen.has(pr.name) || pr.name === 'ระบบภายใน') return; seen.add(pr.name);
        const e = map.get(pr.name) || { name: pr.name, category: pr.category, nonwork: false, bytes: 0, users: [] };
        e.nonwork = e.nonwork || Boolean(pr.nonwork);
        e.bytes += n(pr.bytes);
        e.users.push({ key: p.tracking_key, ref: p, bytes: n(pr.bytes), off: n(pr.off_hours_bytes), first: pr.first_seen, last: pr.last_seen });
        map.set(pr.name, e);
      });
    });
    map.forEach((e) => e.users.sort((a, b) => b.bytes - a.bytes));
    return map;
  }
  function renderReportServices() {
    const list = [...reportServiceIndex().values()].filter((e) => e.nonwork).sort((a, b) => b.bytes - a.bytes);
    $('rSvcList').innerHTML = list.length ? svcHtml(list, 'person') : '<div class="empty">ไม่พบการใช้บริการที่ไม่เกี่ยวกับงานในช่วงที่เลือก</div>';
  }
  function openReportService(name) {
    const e = reportServiceIndex().get(name); if (!e) return;
    S.drawer = { type: 'rservice', key: name };
    $('dTitle').textContent = `ใครใช้ ${name}`;
    $('dSub').textContent = `${e.category || ''} · ${fmtN.format(e.users.length)} เครื่อง · รวม ${bytes(e.bytes)} · ${windowText(S.report)}`;
    $('dTags').innerHTML = e.nonwork ? '<span class="tag nw">ไม่เกี่ยวกับงาน</span>' : '';
    $('dBody').innerHTML = `<div class="card"><div class="table-wrap"><table><thead><tr><th>ผู้ใช้</th><th>IP / MAC</th><th class="num">ปริมาณ</th><th class="num">นอกเวลางาน</th><th class="num">ช่วงเวลาที่ใช้</th></tr></thead><tbody>
      ${e.users.map((u) => { const w = who(u.ref); return `<tr class="click" data-person="${esc(u.key)}"><td><div class="who"><b class="${w.unknown ? 'unk' : ''}">${esc(w.title)}</b><span class="small muted">${w.id ? `<span class="tag id">${esc(w.id)}</span>` : ''}</span></div></td><td><div class="mono">${esc((u.ref.ips || [])[0] || '—')}</div><div class="mono faint">${esc(u.ref.mac || '')}</div></td><td class="num"><b>${bytes(u.bytes)}</b></td><td class="num">${u.off ? `<b style="color:var(--off)">${bytes(u.off)}</b>` : '—'}</td><td class="num small">${u.first ? spanText(u.first, u.last) : '—'}</td></tr>`; }).join('')}
      </tbody></table></div></div>`;
    openDrawer();
  }

  const FILTERS = [
    ['all', 'ทั้งหมด', () => true],
    ['anomaly', '⚠️ การเชื่อมต่อผิดปกติ', (d) => Boolean(anomaly(d))],
    ['online', 'ออนไลน์ตอนนี้', (d) => lastSeenInfo(d).online],
    ['unnamed', 'ยังไม่ระบุชื่อ', (d) => !who(d).name],
    ['off', 'ใช้นอกเวลางาน', (d) => n(d.off_hours_bytes) >= OFF_MIN, true],
    ['nonwork', 'ใช้งานไม่เกี่ยวกับงาน', (d) => isNw(d), true],
    ['macblock', '🚫 บล็อก MAC แล้ว', (d) => Boolean(d.dhcp_blocked)],
    ['newdev', 'เครื่องใหม่วันนี้', (d) => Boolean(d.first_seen_day && S.snap && d.first_seen_day === String(S.snap.date))],
  ];
  function renderChips(list) {
    $('chips').innerHTML = FILTERS.filter((f) => !f[3] || hasV3()).map(([key, label, fn]) => `<button type="button" class="chip ${S.filter === key ? 'on' : ''}" data-filter="${key}">${label}<span class="n">${fmtN.format(list.filter(fn).length)}</span></button>`).join('');
  }
  function filtered(list) {
    const f = FILTERS.find((x) => x[0] === S.filter) || FILTERS[0];
    const q = $('searchInput').value.trim().toLowerCase();
    let out = list.filter(f[2]);
    if (q) out = out.filter((d) => { const w = who(d); return [w.title, w.name, w.id, w.host, d.mac, ...(d.ips || []), ...(d.hostnames || [])].join(' ').toLowerCase().includes(q); });
    const sort = $('sortSelect').value;
    const by = {
      bytes: (a, b) => n(b.bytes) - n(a.bytes),
      recent: (a, b) => String(b.last_seen).localeCompare(String(a.last_seen)),
      off: (a, b) => n(b.off_hours_bytes) - n(a.off_hours_bytes),
      nonwork: (a, b) => n(b.nonwork_bytes) - n(a.nonwork_bytes),
      name: (a, b) => (who(a).unknown - who(b).unknown) || who(a).title.localeCompare(who(b).title, 'th'),
    }[sort];
    return out.sort(by);
  }
  // Unusual connection pattern: far more connections than other machines but very little data per
  // connection - typical of malware beaconing, scanners or a program stuck retrying.
  const SESS_MIN = 5000;            // never flag below this many connections
  const SESS_X = 3;                 // ... and at least 3x the median machine of the same day
  const AVG_MAX = 20 * 1024;        // ... with less than 20 KB per connection on average
  function sessionBaseline(list) {
    const v = list.map((d) => n(d.sessions)).filter((x) => x > 0).sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length / 2)] : 0;
  }
  function anomaly(d) {
    const s = n(d.sessions);
    if (!s) return null;
    const avg = n(d.bytes) / s;
    const base = S.sessBase || 0;
    if (s >= Math.max(SESS_MIN, SESS_X * base) && avg < AVG_MAX) return { sessions: s, avg, base, times: base ? s / base : 0 };
    return null;
  }
  function anomalyText(a) {
    return `เชื่อมต่อ ${fmtN.format(a.sessions)} ครั้ง${a.base ? ` (มากกว่าเครื่องทั่วไป ~${a.times.toFixed(1)} เท่า)` : ''} แต่เฉลี่ยแค่ ${bytes(a.avg)} ต่อครั้ง`;
  }
  function statusTags(d, ls) {
    const tags = [];
    const an = anomaly(d);
    if (d.dhcp_blocked) { const b = d.dhcp_blocked; const st = window.rsmBlockState ? window.rsmBlockState(b, d.last_seen, S.snap && S.snap.lastUpdated) : { active: Boolean(b.traffic_after), label: b.traffic_after ? 'ยังใช้เน็ตอยู่' : 'ไม่มีการใช้อินเทอร์เน็ตแล้ว', note: '' }; tags.push(`<span class="tag bad" title="FortiGate บล็อก MAC นี้ที่ DHCP ตั้งแต่ ${esc(hhmm(b.since))}${st.active ? ' — แต่ยังใช้เน็ตอยู่เพราะ IP เดิมยังไม่หมดอายุ (ล้าง IP ใน DHCP Monitor เพื่อตัดทันที)' : ''}">🚫 บล็อก MAC แล้ว</span>`, `<span class="tag blk ${st.active ? 'bad' : 'on'}" title="${esc(st.note)}">${st.active ? '⚠️ ' : '✓ '}${st.label}</span>`); }
    if (d.first_seen_day && S.snap && d.first_seen_day === String(S.snap.date)) tags.unshift('<span class="tag new" title="MAC นี้ไม่เคยเห็นในเครือข่ายมาก่อน (ประวัติย้อนหลังสูงสุด 90 วัน)">ใหม่วันนี้</span>');
    if (an) tags.push(`<span class="tag bad" title="${esc(anomalyText(an))} — อาจเป็นโปรแกรมแปลกปลอม/มัลแวร์ หรือโปรแกรมที่เชื่อมต่อซ้ำไม่หยุด ควรตรวจเครื่อง">⚠️ ผิดปกติ</span>`);
    if (ls.online) tags.push('<span class="tag on">● ออนไลน์</span>');
    if (n(d.off_hours_bytes) >= OFF_MIN) tags.push(`<span class="tag off">นอกเวลา ${bytes(d.off_hours_bytes)}</span>`);
    if (isNw(d)) tags.push(`<span class="tag nw">ไม่เกี่ยวกับงาน ${bytes(d.nonwork_bytes)}</span>`);
    if (n(d.blocked_count)) tags.push(`<span class="tag bad" title="จำนวนครั้งที่ Web Filter ของ FortiGate บล็อกเว็บ (ส่วนใหญ่เป็นโฆษณา/ตัวติดตาม)">เว็บถูกบล็อก ${fmtN.format(n(d.blocked_count))}</span>`);
    return tags.join('');
  }
  function renderDevices(internal) {
    const list = filtered(internal);
    $('devCount').textContent = `${fmtN.format(list.length)} จาก ${fmtN.format(internal.length)} เครื่อง`;
    if (!list.length) { $('devRows').innerHTML = '<tr><td colspan="5" class="empty">ไม่พบเครื่องที่ตรงกับเงื่อนไข</td></tr>'; return; }
    const max = Math.max(1, ...internal.map((d) => n(d.bytes)));
    const shown = list.slice(0, S.limit);
    $('devRows').innerHTML = shown.map((d) => {
      const w = who(d); const ls = lastSeenInfo(d);
      return `<tr class="click" data-key="${esc(d.tracking_key || d.mac)}"><td><div class="who"><b class="${w.unknown ? 'unk' : ''}">${esc(w.title)}</b><span class="small muted">${w.id ? `<span class="tag id">${esc(w.id)}</span>` : ''}${w.name && w.host ? esc(w.host) : (w.unknown ? 'ยังไม่ผูกชื่อพนักงาน' : '')}</span></div></td><td class="col-net"><div class="mono">${esc((d.ips || [])[0] || '—')}</div><div class="mono faint">${esc(d.mac || 'ไม่มี MAC')}${d.mac ? `<button type="button" class="copy-mac" data-copy-mac="${esc(d.mac)}" title="คัดลอก MAC ${esc(d.mac)}" aria-label="คัดลอก MAC"></button>` : ''}</div></td><td class="num usage"><b>${bytes(d.bytes)}</b><div class="ubar"><i style="width:${Math.max(1, n(d.bytes) / max * 100).toFixed(1)}%"></i></div></td><td>${statusTags(d, ls) || '<span class="faint small">—</span>'}</td><td class="num small ${ls.online ? '' : 'muted'}">${esc(ls.text)}</td></tr>`;
    }).join('') + (list.length > shown.length ? `<tr><td colspan="5" style="text-align:center"><button type="button" class="btn" data-more="1">แสดงเพิ่มอีก ${fmtN.format(Math.min(20, list.length - shown.length))} เครื่อง (ทั้งหมด ${fmtN.format(list.length)})</button></td></tr>` : '');
  }
  async function renderExternal(external) {
    $('extBox').classList.toggle('hidden', !external.length);
    $('extCount').textContent = external.length ? `${fmtN.format(external.length)} IP` : '';
    const top = external.slice().sort((a, b) => n(b.sessions) - n(a.sessions)).slice(0, 100);
    const draw = () => {
      $('extRows').innerHTML = top.map((d) => { const ip = (d.ips || [])[0] || ''; const info = ipInfo.get(ip); const owner = info && typeof info === 'object' ? (info.org || info.domain || '—') : '…'; return `<tr><td class="mono">${esc(ip)}</td><td class="small">${esc(owner)}</td><td class="num">${fmtN.format(n(d.sessions))}</td><td class="num">${bytes(d.bytes)}</td><td class="num small">${esc(hhmm(d.last_seen))}</td></tr>`; }).join('');
    };
    draw();
    if ($('extBox').open && await decodeIps(top.slice(0, 60).map((d) => (d.ips || [])[0]))) draw();
  }

  // ---------------------------------------------------------------- device drawer
  function openDrawer() { $('drawer').classList.add('open'); $('drawer').setAttribute('aria-hidden', 'false'); document.body.style.overflow = 'hidden'; }
  function closeDrawer() { $('drawer').classList.remove('open'); $('drawer').setAttribute('aria-hidden', 'true'); document.body.style.overflow = ''; S.drawer = null; }

  async function openDevice(key) {
    const d = S.devices.find((x) => (x.tracking_key || x.mac) === key); if (!d) return;
    S.drawer = { type: 'device', key, d };
    const w = who(d); const ls = lastSeenInfo(d);
    $('dTitle').textContent = w.title;
    $('dSub').textContent = [(d.ips || []).join(', '), d.mac, w.name ? w.host : ''].filter(Boolean).join(' · ');
    $('dTags').innerHTML = (w.id ? `<span class="tag id">${esc(w.id)}</span>` : '') + statusTags(d, ls);
    openDrawer();
    drawDevice();
    const ips = (d.activities || []).map((a) => a.destination_ip).filter((ip) => ip && !isPrivateIp(ip));
    if (await decodeIps(ips) && S.drawer && S.drawer.key === key) drawDevice();
  }
  function siteRows(d) {
    const acts = (d.activities || []).filter((a) => a.destination_ip);
    const rows = acts.map((a) => {
      const ip = a.destination_ip;
      const agentKnown = a.application && !['ไม่ทราบ', 'ระบบภายใน', 'หลายรายการ'].includes(a.application) && a.category && !['อื่น ๆ', 'ไม่ทราบ', 'หลายประเภท'].includes(a.category);
      let site = isPrivateIp(ip) ? { name: 'ระบบภายในบริษัท', sub: ip, category: 'Internal / LAN', nonwork: false, known: true } : siteName(ip, a.application && a.application !== 'ไม่ทราบ' ? a.application : ip);
      if (agentKnown && !MATCHED(ipInfo.get(ip))) site = { ...site, name: a.application, category: a.category };
      const nonwork = Boolean(a.nonwork) || site.nonwork;
      return { name: site.name, sub: site.sub, category: site.category || a.category || '', nonwork, known: site.known, ip, port: a.destination_port, service: a.service, bytes: n(a.bytes), sessions: n(a.sessions), first: a.first_seen, last: a.last_seen };
    });
    if (S.siteMode === 'all') return rows;
    const g = new Map();
    rows.forEach((r) => {
      const e = g.get(r.name) || { ...r, bytes: 0, sessions: 0, ips: new Set(), first: r.first, last: r.last };
      e.bytes += r.bytes; e.sessions += r.sessions; e.ips.add(r.ip);
      if (r.first && (!e.first || r.first < e.first)) e.first = r.first;
      if (r.last && (!e.last || r.last > e.last)) e.last = r.last;
      e.nonwork = e.nonwork || r.nonwork;
      g.set(r.name, e);
    });
    return [...g.values()].map((e) => ({ ...e, sub: e.ips.size > 1 ? `${e.ips.size} IP · ${e.sub || [...e.ips][0]}` : (e.sub || [...e.ips][0]) })).sort((a, b) => b.bytes - a.bytes);
  }
  function drawDevice() {
    const d = S.drawer && S.drawer.d; if (!d) return;
    const stats = [
      ['ใช้งานรวม', bytes(d.bytes)], ['ส่ง / รับ', `${bytes(d.sent_bytes)} / ${bytes(d.received_bytes)}`],
      ['ช่วงเวลาที่ใช้', `${hhmm(d.first_seen)} – ${hhmm(d.last_seen)} น.`], ['จำนวนการเชื่อมต่อ', fmtN.format(n(d.sessions))],
    ];
    if (d.off_hours_bytes != null) stats.push(['นอกเวลางาน', bytes(d.off_hours_bytes)], ['ไม่เกี่ยวกับงาน', bytes(d.nonwork_bytes)]);
    if (n(d.sessions)) stats.push(['เฉลี่ยต่อการเชื่อมต่อ', bytes(n(d.bytes) / n(d.sessions))]);
    const an = anomaly(d);
    const rows = siteRows(d);
    const pending = (d.activities || []).some((a) => a.destination_ip && !isPrivateIp(a.destination_ip) && ipInfo.get(a.destination_ip) === 'pending');
    const omitted = n(d.activities_omitted);
    $('dBody').innerHTML = `
      ${an ? `<div class="warnbox"><b>⚠️ การเชื่อมต่อผิดปกติ</b><span>${esc(anomalyText(an))} ลักษณะนี้มักเกิดจากโปรแกรมแปลกปลอม/มัลแวร์ที่ติดต่อออกไปเป็นระยะ หรือโปรแกรมที่พยายามเชื่อมต่อซ้ำไม่หยุด ควรตรวจเครื่องนี้ (สแกนไวรัส, ดูโปรแกรมที่เปิดค้าง) และดูรายการปลายทางด้านล่างว่ามีปลายทางที่ถูกเรียกบ่อยผิดปกติหรือไม่</span></div>` : ''}
      <div class="stats">${stats.map(([a, b]) => `<div class="stat"><span>${a}</span><b>${esc(b)}</b></div>`).join('')}</div>
      <div class="card">
        <div class="card-head"><h2>เว็บไซต์และบริการที่เข้าใช้</h2>
          <div class="seg"><button type="button" data-mode="group" class="${S.siteMode === 'group' ? 'on' : ''}">รวมตามบริการ</button><button type="button" data-mode="all" class="${S.siteMode === 'all' ? 'on' : ''}">ทุกปลายทาง</button></div></div>
        ${pending ? '<div class="small muted" style="margin-bottom:8px"><span class="spin"></span>กำลังถอดชื่อเว็บไซต์จาก IP…</div>' : ''}
        <div class="table-wrap"><table><thead><tr><th>เว็บไซต์ / บริการ</th><th>ประเภท</th><th class="num">ปริมาณ</th><th class="num">ครั้ง</th><th class="num">เวลา</th></tr></thead><tbody>
        ${rows.length ? rows.map((r) => `<tr><td class="site"><b>${esc(r.name)}</b><span>${esc(r.sub || '')}${S.siteMode === 'all' ? ` · ${esc(r.ip)}${r.port ? ':' + esc(r.port) : ''} ${esc(r.service || '')}` : ''}</span></td><td>${r.nonwork ? '<span class="tag nw">ไม่เกี่ยวกับงาน</span>' : ''}<span class="small muted">${esc(r.category || '')}</span></td><td class="num">${bytes(r.bytes)}</td><td class="num">${fmtN.format(r.sessions)}</td><td class="num small">${esc(hhmm(r.first))}–${esc(hhmm(r.last))}</td></tr>`).join('') : '<tr><td colspan="5" class="empty">ไม่มีรายละเอียดปลายทาง</td></tr>'}
        </tbody></table></div>
        <p class="small faint" style="margin:10px 0 0">แสดงปลายทางที่ใช้มากที่สุด${omitted ? ` (ไม่แสดงอีก ${fmtN.format(omitted)} ปลายทางที่ใช้น้อย)` : ''} · ชื่อได้จาก Reverse DNS และเจ้าของ IP เป็นค่าประมาณ เช่น วิดีโอที่มาจาก cache ของ ISP จะแสดงเป็นชื่อ ISP</p>
      </div>`;
  }

  // ---------------------------------------------------------------- report
  // ช่วงเวลา: วันที่ + ชั่วโมง (เวลาสิ้นสุดไม่รวมชั่วโมงนั้น เช่น 16:00 = ถึง 15:59)
  const addDays = (iso, k) => new Date(Date.parse(`${iso}T00:00:00Z`) + k * 86400000).toISOString().slice(0, 10);
  const bkkHour = () => parseInt(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', hourCycle: 'h23' }).format(new Date()), 10);
  const pad2 = (v) => String(v).padStart(2, '0');
  const PRESETS = [
    ['today', 'วันนี้', () => { const t = bkkDate(); return [t, 0, t, Math.min(24, bkkHour() + 1)]; }],
    ['yesterday', 'เมื่อวาน', () => { const y = addDays(bkkDate(), -1); return [y, 0, y, 24]; }],
    ['daily', '16:00 เมื่อวาน – 16:00 วันนี้', () => { const t = bkkDate(); return [addDays(t, -1), 16, t, 16]; }],
    ['night', 'นอกเวลางานเมื่อคืน', () => { const t = bkkDate(); const c = workCfg(); return [addDays(t, -1), c.end, t, c.start]; }],
    ['week', '7 วันล่าสุด', () => { const t = bkkDate(); return [addDays(t, -6), 0, t, Math.min(24, bkkHour() + 1)]; }],
    ['month', 'เดือนนี้', () => { const t = bkkDate(); return [`${t.slice(0, 8)}01`, 0, t, Math.min(24, bkkHour() + 1)]; }],
  ];
  function rangeInit() {
    if (S.rangeReady) return;
    S.rangeReady = true;
    $('rStartHour').innerHTML = Array.from({ length: 24 }, (_, h) => `<option value="${h}">${pad2(h)}:00</option>`).join('');
    $('rEndHour').innerHTML = Array.from({ length: 24 }, (_, i) => i + 1).map((h) => `<option value="${h}">${h === 24 ? '24:00 (สิ้นวัน)' : `${pad2(h)}:00`}</option>`).join('');
    $('rStartDate').max = bkkDate(); $('rEndDate').max = bkkDate();
    $('rPresets').innerHTML = PRESETS.map(([k, label]) => `<button type="button" class="chip" data-preset="${k}">${label}</button>`).join('');
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem('rsm-range') || 'null'); } catch (e) { /* ไม่มี storage */ }
    if (saved && saved.preset) applyPreset(saved.preset);
    else if (saved && saved.sd) { setRange([saved.sd, saved.sh, saved.ed, saved.eh]); runReport(); }
    else applyPreset('daily');
  }
  function setRange([sd, sh, ed, eh], preset = '') {
    $('rStartDate').value = sd; $('rStartHour').value = String(sh);
    $('rEndDate').value = ed; $('rEndHour').value = String(eh);
    S.preset = preset;
    document.querySelectorAll('#rPresets [data-preset]').forEach((b) => b.classList.toggle('on', b.dataset.preset === preset));
  }
  function applyPreset(key) {
    const p = PRESETS.find((x) => x[0] === key) || PRESETS[2];
    setRange(p[2](), p[0]);
    runReport();
  }
  function readRange() {
    const sd = $('rStartDate').value; const ed = $('rEndDate').value;
    const sh = parseInt($('rStartHour').value, 10); const eh = parseInt($('rEndHour').value, 10);
    if (!sd || !ed) return { error: 'เลือกวันที่เริ่มและวันที่สิ้นสุด' };
    const start = `${sd}T${pad2(sh)}:00`;
    const end = eh === 24 ? `${addDays(ed, 1)}T00:00` : `${ed}T${pad2(eh)}:00`;
    const hours = (Date.parse(`${end}:00Z`) - Date.parse(`${start}:00Z`)) / 3600000;
    if (!(hours > 0)) return { error: 'เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่ม' };
    if (hours > 31 * 24) return { error: 'เลือกช่วงได้ไม่เกิน 31 วัน' };
    return { sd, sh, ed, eh, start, end, hours };
  }
  async function runReport() {
    const rg = readRange();
    if (rg.error) { reportEmpty(rg.error, 'warn'); return; }
    try { localStorage.setItem('rsm-range', JSON.stringify(S.preset ? { preset: S.preset } : { sd: rg.sd, sh: rg.sh, ed: rg.ed, eh: rg.eh })); } catch (e) { /* ไม่มี storage */ }
    const seq = (S.reportSeq || 0) + 1; S.reportSeq = seq;
    $('rRun').disabled = true;
    $('reportNotice').className = 'notice info'; $('reportNotice').innerHTML = '<span class="spin"></span>กำลังรวมข้อมูลรายชั่วโมง…';
    $('reportRows').innerHTML = '<tr><td colspan="7" class="empty"><span class="spin"></span>กำลังโหลด…</td></tr>';
    try {
      const r = await fetch(`/api/usage?start=${encodeURIComponent(rg.start)}&end=${encodeURIComponent(rg.end)}&nwMb=10`, { cache: 'no-store', credentials: 'same-origin' });
      const data = await r.json().catch(() => null);
      if (seq !== S.reportSeq) return;
      if (!r.ok) throw new Error((data && data.error) || `ดึงรายงานไม่สำเร็จ (HTTP ${r.status})`);
      S.report = data;
      if (!data.people.length) { reportEmpty(emptyReason(data)); return; }
      renderReport();
    } catch (e) { if (seq === S.reportSeq) { S.report = null; reportEmpty(e.message, 'warn'); } }
    finally { if (seq === S.reportSeq) $('rRun').disabled = false; }
  }
  const spanText = (a, b) => (String(a).slice(0, 10) === String(b).slice(0, 10)
    ? `${thaiDate(a, false)} ${hhmm(a)}–${hhmm(b)}` : `${thaiDate(a, false)} ${hhmm(a)} – ${thaiDate(b, false)} ${hhmm(b)}`);
  function windowText(r) {
    if (!r) return '';
    const endLabel = hhmm(r.windowEnd) === '00:00' ? `${thaiDate(addDays(String(r.windowEnd).slice(0, 10), -1), false)} 24:00` : `${thaiDate(r.windowEnd, false)} ${hhmm(r.windowEnd)}`;
    return `${thaiDate(r.windowStart, false)} ${hhmm(r.windowStart)} – ${endLabel} น.`;
  }
  // ช่วงที่ไม่มีข้อมูล / ข้อมูลไม่ครบ
  function coverageGaps(r) {
    const gaps = []; const legacy = []; const approx = [];
    const start = String(r.windowStart); const end = String(r.windowEnd); const today = bkkDate();
    Object.entries(r.dataCoverage || {}).forEach(([date, c]) => {
      if (!c.hourly) { (c.legacy ? legacy : gaps).push(c.legacy ? thaiDate(date, false) : `${thaiDate(date, false)} ไม่มีข้อมูล`); return; }
      if (c.approx) approx.push(thaiDate(date, false));
      const from = start.slice(0, 10) === date ? start : `${date} 00:00`;
      const to = end.slice(0, 10) === date ? end : `${date} 24:00`;
      if (from >= to) return;
      const first = String(c.first || ''); const last = String(c.last || '');
      if (first && first.slice(0, 16) > from && timeGap(from, first) > 45) gaps.push(`${thaiDate(date, false)} log เริ่ม ${hhmm(first)} น.`);
      const stillRunning = date === today && !c.complete;
      if (last && !stillRunning && last.slice(0, 16) < to && timeGap(last, to) > 45) gaps.push(`${thaiDate(date, false)} log หยุด ${hhmm(last)} น.`);
    });
    return { gaps, legacy, approx };
  }
  function timeGap(a, b) {
    const p = (s) => { const [d, t = '00:00'] = String(s).split(' '); const [h, m] = t.split(':').map(Number); return Date.parse(`${d}T00:00:00Z`) / 60000 + h * 60 + (m || 0); };
    return p(b) - p(a);
  }
  function coverageText(r) {
    const { gaps, legacy, approx } = coverageGaps(r); const parts = [];
    if (approx.length) parts.push(`ข้อมูล ${approx.join(', ')} มาจาก Agent ตัวเก่า เป็นค่าประมาณ: แบ่งรายชั่วโมงจากเวลาเริ่ม–เลิกใช้ของแต่ละเครื่อง ปริมาณอาจต่ำกว่าจริง และไม่มีรายการที่ถูกบล็อก (ติดตั้ง Agent v3 เพื่อให้แม่นยำ)`);
    if (gaps.length) parts.push(`ข้อมูลไม่ครบ: ${gaps.join(' · ')} (เครื่องที่รัน Fastvue Syslog อาจปิดอยู่ช่วงนั้น)`);
    if (legacy.length) parts.push(`${legacy.join(', ')} มีแต่ข้อมูลจาก Agent ตัวเก่าที่ไม่มีรายชั่วโมง จึงไม่ถูกนับ`);
    return parts.join(' — ');
  }
  function emptyReason(r) {
    const cov = Object.values(r.dataCoverage || {});
    if (!cov.some((c) => c.hourly)) {
      return `ยังไม่มีข้อมูลรายชั่วโมงของ ${windowText(r)} — ข้อมูลนี้ส่งมาจาก Agent v3 (ติดตั้งแล้วระบบจะย้อนอ่าน log เก่าที่ยังเก็บในเครื่อง Fastvue ให้อัตโนมัติ)`;
    }
    return `ไม่พบการใช้งานในช่วง ${windowText(r)}${coverageText(r) ? ` — ${coverageText(r)}` : ''}`;
  }
  function reportEmpty(msg, kind = 'info') {
    $('reportNotice').textContent = msg; $('reportNotice').className = kind === 'warn' ? 'notice' : 'notice info';
    ['rPeople', 'rOff', 'rNw', 'rBlocked'].forEach((id) => { $(id).textContent = '—'; });
    ['rPeopleSub', 'rOffSub', 'rNwSub'].forEach((id) => { $(id).textContent = '—'; });
    $('reportWindow').textContent = ''; $('reportChips').innerHTML = '';
    $('reportRows').innerHTML = '<tr><td colspan="7" class="empty">ไม่มีรายงาน</td></tr>';
    $('reportProviders').innerHTML = '<div class="empty">ยังไม่มีข้อมูล</div>';
    $('rSvcList').innerHTML = '<div class="empty">ยังไม่มีข้อมูล</div>';
    $('reportCsv').disabled = true;
  }
  const rOffMin = () => n(((S.report || {}).thresholds || {}).offHoursBytes) || OFF_MIN;
  const rNwMin = () => n(((S.report || {}).thresholds || {}).nonworkBytes) || NW_MIN;
  const R_FILTERS = [
    ['all', 'ทั้งหมด', () => true],
    ['off', 'ใช้นอกเวลางาน', (p) => n(p.off_hours_bytes) >= rOffMin()],
    ['nonwork', 'ใช้งานไม่เกี่ยวกับงาน', (p) => isNw(p, rNwMin())],
    ['blocked', 'ถูกบล็อก', (p) => n(p.blocked_count) > 0],
  ];
  function renderReport() {
    const r = S.report; if (!r) return;
    const t = r.totals || {};
    const warn = coverageText(r);
    $('reportNotice').textContent = warn; $('reportNotice').className = warn ? 'notice' : 'notice hidden';
    $('rPeople').textContent = fmtN.format(n(t.people));
    $('rPeopleSub').textContent = `ใช้งานรวม ${bytes(t.bytes)}`;
    $('rOff').textContent = `${fmtN.format(r.people.filter(R_FILTERS[1][2]).length)} เครื่อง`;
    $('rOffSub').textContent = `รวม ${bytes(t.off_hours_bytes)} (นับเมื่อเกิน ${bytes(rOffMin())})`;
    $('rNw').textContent = `${fmtN.format(r.people.filter(R_FILTERS[2][2]).length)} เครื่อง`;
    $('rNwSub').textContent = `รวม ${bytes(t.nonwork_bytes)} · นอกเวลา ${bytes(t.nonwork_off_hours_bytes)}`;
    $('rBlocked').textContent = fmtN.format(r.people.reduce((s, p) => s + n(p.blocked_count), 0));
    $('reportWindow').textContent = `${windowText(r)} · ${fmtN.format(n(r.hours))} ชั่วโมง · ดึงเมื่อ ${clock(r.generatedAt)}`;
    $('reportClass').textContent = 'จำแนกจากเจ้าของ IP ปลายทาง';
    $('reportCsv').disabled = false;
    $('reportChips').innerHTML = R_FILTERS.map(([k, label, fn]) => `<button type="button" class="chip ${S.reportFilter === k ? 'on' : ''}" data-rfilter="${k}">${label}<span class="n">${fmtN.format(r.people.filter(fn).length)}</span></button>`).join('');
    renderReportServices();
    $('reportProviders').innerHTML = rankHtml((r.providers || []).filter((p) => p.name !== 'ระบบภายใน').slice(0, 12).map((p) => ({ name: p.name, bytes: n(p.bytes), nonwork: p.nonwork })));
    renderReportRows();
  }
  function reportPeople() {
    const r = S.report; if (!r) return [];
    const f = R_FILTERS.find((x) => x[0] === S.reportFilter) || R_FILTERS[0];
    const q = $('reportSearch').value.trim().toLowerCase();
    return r.people.filter(f[2]).filter((p) => { if (!q) return true; const w = who(p); return [w.title, w.name, w.id, p.mac, ...(p.ips || []), ...(p.hostnames || [])].join(' ').toLowerCase().includes(q); });
  }
  function renderReportRows() {
    const list = reportPeople();
    if (!list.length) { $('reportRows').innerHTML = '<tr><td colspan="7" class="empty">ไม่พบรายการที่ตรงกับเงื่อนไข</td></tr>'; return; }
    $('reportRows').innerHTML = list.map((p) => {
      const w = who(p);
      const offHit = n(p.off_hours_bytes) >= rOffMin(); const nwHit = isNw(p, rNwMin());
      const nw = (p.nonwork_providers || []).slice(0, 3).map((e) => `<span class="tag nw">${esc(e.name)} ${bytes(e.bytes)}</span>`).join('');
      return `<tr class="click" data-person="${esc(p.tracking_key)}"><td><div class="who"><b class="${w.unknown ? 'unk' : ''}">${esc(w.title)}</b><span class="small muted">${w.id ? `<span class="tag id">${esc(w.id)}</span>` : ''}${esc((p.ips || [])[0] || '')}</span></div></td><td class="num">${bytes(p.bytes)}</td><td class="num">${n(p.off_hours_bytes) ? (offHit ? `<b style="color:var(--off)">${bytes(p.off_hours_bytes)}</b>` : `<span class="faint">${bytes(p.off_hours_bytes)}</span>`) : '—'}</td><td class="small">${p.off_hours_first && offHit ? `${esc(thaiDate(p.off_hours_first, false))} ${hhmm(p.off_hours_first)}–${hhmm(p.off_hours_last)}` : '<span class="faint">—</span>'}</td><td class="num">${n(p.nonwork_bytes) ? (nwHit ? `<b style="color:var(--warn)">${bytes(p.nonwork_bytes)}</b>` : `<span class="faint">${bytes(p.nonwork_bytes)}</span>`) : '—'}</td><td>${nw || '<span class="faint">—</span>'}</td><td class="num">${n(p.blocked_count) ? `<span class="tag bad">${fmtN.format(n(p.blocked_count))}</span>` : '—'}</td></tr>`;
    }).join('');
  }
  function openPerson(key) {
    const r = S.report; const p = r && r.people.find((x) => x.tracking_key === key); if (!p) return;
    S.drawer = { type: 'person', key };
    const w = who(p);
    $('dTitle').textContent = w.title;
    $('dSub').textContent = [(p.ips || []).join(', '), p.mac, w.name ? w.host : ''].filter(Boolean).join(' · ');
    $('dTags').innerHTML = (w.id ? `<span class="tag id">${esc(w.id)}</span>` : '') + (n(p.off_hours_bytes) >= rOffMin() ? '<span class="tag off">ใช้นอกเวลางาน</span>' : '') + (isNw(p, rNwMin()) ? '<span class="tag nw">ใช้งานไม่เกี่ยวกับงาน</span>' : '');
    const cfg = { days: (r.workHours || {}).days || [0, 1, 2, 3, 4, 5], start: parseInt((r.workHours || {}).start || '08', 10), end: parseInt((r.workHours || {}).end || '17', 10) };
    // ช่วงยาวเกิน 3 วัน: รวมเป็นรายวัน (แยกในเวลา/นอกเวลา ไม่ได้ จึงใช้สีปกติ)
    const daily = (p.hourly || []).length > 72;
    let hours = p.hourly || [];
    if (daily) {
      const m = new Map(); hours.forEach((h) => { const d = String(h.t).slice(0, 10); m.set(d, (m.get(d) || 0) + n(h.bytes)); });
      hours = [...m.entries()].map(([d, b]) => ({ t: `${d} 12:00`, bytes: b, day: true }));
    }
    const max = Math.max(1, ...hours.map((h) => n(h.bytes)));
    const provs = (p.top_providers || []).slice(); (p.nonwork_providers || []).forEach((e) => { if (!provs.some((x) => x.name === e.name)) provs.push(e); });
    $('dBody').innerHTML = `
      <div class="stats">
        <div class="stat"><span>ใช้งานรวม</span><b>${bytes(p.bytes)}</b></div>
        <div class="stat"><span>ในเวลางาน</span><b>${bytes(p.work_bytes)}</b></div>
        <div class="stat"><span>นอกเวลางาน</span><b>${bytes(p.off_hours_bytes)}</b></div>
        <div class="stat"><span>ไม่เกี่ยวกับงาน</span><b>${bytes(p.nonwork_bytes)}</b></div>
      </div>
      ${p.first_seen ? `<p class="small muted" style="margin:-4px 0 12px">ใช้งานในช่วงที่เลือก: ${esc(spanText(p.first_seen, p.last_seen))} น. · ${esc(windowText(r))}</p>` : ''}
      ${p.off_hours_first ? `<div class="notice info">ใช้งานนอกเวลางานช่วง ${esc(thaiDate(p.off_hours_first, false))} ${hhmm(p.off_hours_first)} น. ถึง ${esc(thaiDate(p.off_hours_last, false))} ${hhmm(p.off_hours_last)} น. รวม ${bytes(p.off_hours_bytes)}</div>` : ''}
      <div class="card"><div class="card-head"><h2>${daily ? 'การใช้งานรายวัน' : 'การใช้งานรายชั่วโมง'}</h2><span class="small muted">${daily ? `${fmtN.format(hours.length)} วันที่มีการใช้งาน` : 'สีม่วง = นอกเวลางาน · แสดงเฉพาะชั่วโมงที่มีการใช้งาน'}</span></div>
        ${hours.length ? `<div class="minichart">${hours.map((h) => `<div class="${h.day || isWorkHour(h.t, parseInt(String(h.t).slice(11, 13), 10), cfg) ? '' : 'off'}" style="height:${Math.max(2, n(h.bytes) / max * 100).toFixed(1)}%" title="${esc(thaiDate(h.t, false))}${h.day ? '' : ` ${hhmm(h.t)} น.`} · ${bytes(h.bytes)}"></div>`).join('')}</div><div class="small faint" style="display:flex;justify-content:space-between;margin-top:4px"><span>${esc(thaiDate(hours[0].t, false))}${daily ? '' : ` ${hhmm(hours[0].t)}`}</span><span>${esc(thaiDate(hours[hours.length - 1].t, false))}${daily ? '' : ` ${hhmm(hours[hours.length - 1].t)}`}</span></div>` : '<div class="empty">ไม่มีข้อมูล</div>'}
      </div>
      <div class="card"><div class="card-head"><h2>บริการที่ใช้</h2></div>
        <div class="table-wrap"><table><thead><tr><th>บริการ / เจ้าของ IP</th><th>ประเภท</th><th class="num">รวม</th><th class="num">นอกเวลางาน</th></tr></thead><tbody>
        ${provs.length ? provs.map((e) => `<tr><td class="site"><b>${esc(e.name)}</b>${e.first_seen ? `<span>${esc(spanText(e.first_seen, e.last_seen))} น.</span>` : ''}</td><td>${e.nonwork ? '<span class="tag nw">ไม่เกี่ยวกับงาน</span>' : ''}<span class="small muted">${esc(e.category || '')}</span></td><td class="num">${bytes(e.bytes)}</td><td class="num">${n(e.off_hours_bytes) ? bytes(e.off_hours_bytes) : '—'}</td></tr>`).join('') : '<tr><td colspan="4" class="empty">ไม่มีข้อมูล</td></tr>'}
        </tbody></table></div></div>
      <div class="card"><div class="card-head"><h2>ถูก Web Filter บล็อก</h2></div>
        <div class="table-wrap"><table><thead><tr><th>เว็บไซต์</th><th>หมวด</th><th class="num">ครั้ง</th><th class="num">นอกเวลา</th></tr></thead><tbody>
        ${(p.blocked || []).length ? p.blocked.map((b) => `<tr><td class="site"><b>${esc(b.host)}</b></td><td class="small">${esc(b.category || '—')}</td><td class="num">${fmtN.format(n(b.count))}</td><td class="num">${n(b.off_hours_count) || '—'}</td></tr>`).join('') : '<tr><td colspan="4" class="empty">ไม่มีรายการถูกบล็อก</td></tr>'}
        </tbody></table></div></div>`;
    openDrawer();
  }
  // ---------------------------------------------------------------- Excel (.xlsx) โดยไม่ต้องใช้ไลบรารีภายนอก
  const XL = (() => {
    const enc = new TextEncoder();
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[i] = c >>> 0; }
    const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    function zip(files) {
      const parts = []; const central = []; let offset = 0;
      files.forEach((f) => {
        const name = enc.encode(f.name); const data = enc.encode(f.data); const crc = crc32(data);
        const h = new DataView(new ArrayBuffer(30));
        h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(12, 0x21, true);
        h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
        parts.push(new Uint8Array(h.buffer), name, data);
        const c = new DataView(new ArrayBuffer(46));
        c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(14, 0x21, true);
        c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
        central.push(new Uint8Array(c.buffer), name);
        offset += 30 + name.length + data.length;
      });
      const size = central.reduce((s, p) => s + p.length, 0);
      const e = new DataView(new ArrayBuffer(22));
      e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, offset, true);
      return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    }
    const x = (v) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const col = (i) => { let s = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
    // สไตล์: 1 หัวตาราง, 2 ตัวเลข 0.00, 3 จำนวนเต็ม, 4 หัวเรื่อง, 5 ตัวหนา, 6 ข้อความตัดบรรทัด
    const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts><fonts count="4"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font><font><b/><sz val="14"/><name val="Tahoma"/></font><font><b/><sz val="11"/><name val="Tahoma"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2563EB"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    function sheetXml(sh) {
      const rows = sh.rows.map((row, ri) => `<row r="${ri + 1}">${row.map((cell, ci) => {
        if (cell == null || cell === '') return '';
        const c = typeof cell === 'object' ? cell : { v: cell };
        const ref = `${col(ci)}${ri + 1}`;
        const s = c.s != null ? c.s : (typeof c.v === 'number' ? (Number.isInteger(c.v) ? 3 : 2) : 0);
        if (typeof c.v === 'number' && Number.isFinite(c.v)) return `<c r="${ref}" s="${s}"><v>${c.v}</v></c>`;
        return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${x(c.v)}</t></is></c>`;
      }).join('')}</row>`).join('');
      const pane = sh.freeze ? `<pane ySplit="${sh.freeze}" topLeftCell="A${sh.freeze + 1}" activePane="bottomLeft" state="frozen"/>` : '';
      const cols = (sh.widths || []).map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
      const filter = sh.filter && sh.rows.length > 1 ? `<autoFilter ref="A1:${col(sh.rows[0].length - 1)}${sh.rows.length}"/>` : '';
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${rows}</sheetData>${filter}</worksheet>`;
    }
    function book(sheets) {
      const names = sheets.map((s) => x(s.name.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31)));
      const defined = sheets.map((s, i) => (s.filter && s.rows.length > 1 ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${names[i]}'!$A$1:$${col(s.rows[0].length - 1)}$${s.rows.length}</definedName>` : '')).join('');
      return zip([
        { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
        { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
        { name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((nm, i) => `<sheet name="${nm}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${defined ? `<definedNames>${defined}</definedNames>` : ''}</workbook>` },
        { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
        { name: 'xl/styles.xml', data: STYLES },
        ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) })),
      ]);
    }
    return { book };
  })();

  function downloadXlsx() {
    const r = S.report; if (!r) return;
    const mb = (v) => Math.round(n(v) / MB * 100) / 100;
    const H = (v) => ({ v, s: 1 });
    const people = reportPeople();
    const t = r.totals || {};
    const wh = r.workHours || {};
    const filterLabel = (R_FILTERS.find((f) => f[0] === S.reportFilter) || R_FILTERS[0])[1];
    const q = $('reportSearch').value.trim();
    const nameOf = (p) => { const w = who(p); return w.name || w.title; };
    const nwUsers = new Map();
    people.forEach((p) => (p.nonwork_providers || []).forEach((e) => {
      const s = nwUsers.get(e.name) || { name: e.name, category: e.category, bytes: 0, users: 0 };
      s.bytes += n(e.bytes); s.users += 1; nwUsers.set(e.name, s);
    }));
    const services = [...nwUsers.values()].sort((a, b) => b.bytes - a.bytes);
    const note = coverageText(r);

    const summary = [
      [{ v: 'รายงานการใช้งานอินเทอร์เน็ตของพนักงาน', s: 4 }],
      [],
      [{ v: 'ช่วงเวลา', s: 5 }, windowText(r)],
      [{ v: 'จำนวนชั่วโมง', s: 5 }, n(r.hours)],
      [{ v: 'ดึงข้อมูลเมื่อ', s: 5 }, `${thaiDate(bkkDate())} ${clock(r.generatedAt)} น.`],
      [{ v: 'เวลางาน', s: 5 }, `${(wh.dayNames || ['จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส']).join(' ')} ${wh.start || '08:00'}–${wh.end || '17:00'} น.`],
      [{ v: 'รายการที่ส่งออก', s: 5 }, `${filterLabel}${q ? ` · ค้นหา "${q}"` : ''} (${fmtN.format(people.length)} เครื่อง)`],
      [],
      [H('สรุป'), H('จำนวน'), H('หน่วย')],
      ['เครื่องที่ใช้งานในช่วงนี้', n(t.people), 'เครื่อง'],
      ['ปริมาณใช้งานรวม', Math.round(n(t.bytes) / MB / 1024 * 100) / 100, 'GB'],
      [`ใช้งานนอกเวลางาน (เกิน ${bytes(rOffMin())})`, r.people.filter(R_FILTERS[1][2]).length, 'เครื่อง'],
      ['ปริมาณใช้งานนอกเวลางาน', mb(t.off_hours_bytes), 'MB'],
      [`ใช้บริการไม่เกี่ยวกับงาน (รวมเกิน ${bytes(rNwMin())} หรือแอปเดียวเกิน ${bytes(NW_APP_MIN)})`, r.people.filter(R_FILTERS[2][2]).length, 'เครื่อง'],
      ['ปริมาณบริการไม่เกี่ยวกับงาน', mb(t.nonwork_bytes), 'MB'],
      ['ถูก Web Filter บล็อก', r.people.reduce((s, p) => s + n(p.blocked_count), 0), 'ครั้ง'],
      [],
      [H('บริการที่ไม่เกี่ยวกับงาน'), H('จำนวนเครื่อง'), H('ปริมาณ (MB)')],
      ...(services.length ? services.map((s) => [s.name, s.users, mb(s.bytes)]) : [['ไม่พบ']]),
      [],
      [{ v: 'หมายเหตุ', s: 5 }, { v: [note, 'ชื่อบริการจำแนกจากเจ้าของ IP ปลายทาง เพราะ log ของ FortiGate ไม่มีชื่อเว็บไซต์ จึงเป็นค่าประมาณ', 'MB = เมกะไบต์ (1 GB = 1,024 MB)'].filter(Boolean).join('\n'), s: 6 }],
    ];
    const personRows = people.map((p) => {
      const w = who(p);
      return [w.id, nameOf(p), w.host, (p.ips || []).join(', '), p.mac || '', mb(p.bytes), mb(p.work_bytes), mb(p.off_hours_bytes),
        p.off_hours_first ? p.off_hours_first.slice(0, 16) : '', p.off_hours_last ? p.off_hours_last.slice(0, 16) : '',
        mb(p.nonwork_bytes), mb(p.nonwork_off_hours_bytes),
        (p.nonwork_providers || []).slice(0, 5).map((e) => `${e.name} (${mb(e.bytes)} MB)`).join(', '), n(p.blocked_count)];
    });
    const svcRows = [];
    services.forEach((s) => people
      .map((p) => ({ p, e: (p.nonwork_providers || []).find((x) => x.name === s.name) }))
      .filter((o) => o.e).sort((a, b) => n(b.e.bytes) - n(a.e.bytes))
      .forEach(({ p, e }) => { const w = who(p); svcRows.push([s.name, e.category || '', w.id, nameOf(p), (p.ips || [])[0] || '', p.mac || '', mb(e.bytes), mb(e.off_hours_bytes), String(e.first_seen || '').slice(0, 16), String(e.last_seen || '').slice(0, 16)]); }));
    const blockRows = [];
    people.forEach((p) => (p.blocked || []).forEach((b) => { const w = who(p); blockRows.push([w.id, nameOf(p), (p.ips || [])[0] || '', b.host, b.category || '', n(b.count), n(b.off_hours_count)]); }));

    const blob = XL.book([
      { name: 'สรุป', widths: [44, 60, 14], rows: summary },
      { name: 'รายบุคคล', freeze: 1, filter: true, widths: [13, 30, 22, 16, 19, 14, 14, 14, 17, 17, 14, 16, 60, 11],
        rows: [['รหัสพนักงาน', 'ชื่อ', 'ชื่อเครื่อง', 'IP', 'MAC', 'ใช้งานรวม (MB)', 'ในเวลางาน (MB)', 'นอกเวลางาน (MB)', 'นอกเวลา ตั้งแต่', 'นอกเวลา ถึง', 'ไม่เกี่ยวกับงาน (MB)', 'ไม่เกี่ยวกับงาน นอกเวลา (MB)', 'บริการไม่เกี่ยวกับงาน', 'ถูกบล็อก (ครั้ง)'].map(H), ...personRows] },
      { name: 'บริการไม่เกี่ยวกับงาน', freeze: 1, filter: true, widths: [26, 18, 13, 30, 16, 19, 14, 16, 17, 17],
        rows: [['บริการ', 'ประเภท', 'รหัสพนักงาน', 'ชื่อ', 'IP', 'MAC', 'ปริมาณ (MB)', 'นอกเวลางาน (MB)', 'ใช้ครั้งแรก', 'ใช้ล่าสุด'].map(H), ...svcRows] },
      { name: 'ถูกบล็อก', freeze: 1, filter: true, widths: [13, 30, 16, 40, 24, 12, 16],
        rows: [['รหัสพนักงาน', 'ชื่อ', 'IP', 'เว็บไซต์', 'หมวด', 'ครั้ง', 'นอกเวลางาน (ครั้ง)'].map(H), ...blockRows] },
    ]);
    const tag = (s) => String(s || '').replace(' ', '_').replace(':', '');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `internet-report_${tag(r.windowStart)}_to_${tag(r.windowEnd)}.xlsx`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------------------------------------------------------------- view + events
  function showView(v) {
    S.view = v;
    $('viewLive').classList.toggle('hidden', v !== 'live');
    $('viewReport').classList.toggle('hidden', v !== 'report');
    $('tabLive').classList.toggle('on', v === 'live');
    $('tabReport').classList.toggle('on', v === 'report');
    try { localStorage.setItem('rsm-view', v); } catch (e) { /* ไม่มี storage */ }
    if (v === 'report') rangeInit();
  }
  $('tabLive').addEventListener('click', () => showView('live'));
  $('tabReport').addEventListener('click', () => showView('report'));
  $('refreshBtn').addEventListener('click', () => { poll(); loadOwners(); });
  $('dateInput').addEventListener('change', () => { S.snap = null; poll(); });
  $('searchInput').addEventListener('input', () => { S.limit = 20; if (S.snap) renderDevices(S.devices.filter(isInternal)); });
  $('sortSelect').addEventListener('change', () => S.snap && renderDevices(S.devices.filter(isInternal)));
  $('chips').addEventListener('click', (e) => { const b = e.target.closest('[data-filter]'); if (!b) return; S.filter = b.dataset.filter; S.limit = 20; renderLive(); });
  $('devRows').addEventListener('click', (e) => {
    if (e.target.closest('[data-more]')) { S.limit += 20; renderDevices(S.devices.filter(isInternal)); return; }
    const tr = e.target.closest('tr[data-key]'); if (tr) openDevice(tr.dataset.key);
  });
  $('extBox').addEventListener('toggle', () => { if ($('extBox').open && S.snap) renderExternal(S.devices.filter((d) => !isInternal(d))); });
  $('rangeForm').addEventListener('submit', (e) => { e.preventDefault(); runReport(); });
  ['rStartDate', 'rStartHour', 'rEndDate', 'rEndHour'].forEach((id) => $(id).addEventListener('change', () => setRange([$('rStartDate').value, $('rStartHour').value, $('rEndDate').value, $('rEndHour').value])));
  $('rPresets').addEventListener('click', (e) => { const b = e.target.closest('[data-preset]'); if (b) applyPreset(b.dataset.preset); });
  $('reportSearch').addEventListener('input', renderReportRows);
  $('reportChips').addEventListener('click', (e) => { const b = e.target.closest('[data-rfilter]'); if (!b) return; S.reportFilter = b.dataset.rfilter; renderReport(); });
  $('reportRows').addEventListener('click', (e) => { const tr = e.target.closest('tr[data-person]'); if (tr) openPerson(tr.dataset.person); });
  $('reportCsv').addEventListener('click', downloadXlsx);
  const svcClick = (report) => (e) => {
    const dev = e.target.closest('[data-dev]'); if (dev) { openDevice(dev.dataset.dev); return; }
    const per = e.target.closest('[data-person]'); if (per) { openPerson(per.dataset.person); return; }
    const sv = e.target.closest('[data-service]'); if (sv) (report ? openReportService : openService)(sv.dataset.service);
  };
  $('svcList').addEventListener('click', svcClick(false));
  $('topServices').addEventListener('click', svcClick(false));
  $('rSvcList').addEventListener('click', svcClick(true));
  $('reportProviders').addEventListener('click', svcClick(true));
  $('drawer').addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) { closeDrawer(); return; }
    if (S.drawer && S.drawer.type === 'service') { const r = e.target.closest('[data-dev]'); if (r) { openDevice(r.dataset.dev); return; } }
    if (S.drawer && S.drawer.type === 'rservice') { const r = e.target.closest('[data-person]'); if (r) { openPerson(r.dataset.person); return; } }
    const m = e.target.closest('[data-mode]');
    if (m) { S.siteMode = m.dataset.mode; drawDevice(); }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.drawer) closeDrawer(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });

  $('dateInput').value = bkkDate();
  $('dateInput').max = bkkDate();
  try { if (localStorage.getItem('rsm-view') === 'report') showView('report'); } catch (e) { /* ไม่มี storage */ }
  // ให้ไฟล์เสริม (todo.js ฯลฯ) ใช้เกณฑ์เดียวกับหน้านี้
  window.rsmApp = { isNw, anomaly, anomalyText, who, lastSeenInfo, bytes, isInternal: (d) => isInternal(d) };
  loadOwners().finally(poll);
  setInterval(poll, 60000);
  setInterval(loadOwners, 60000);
})();
