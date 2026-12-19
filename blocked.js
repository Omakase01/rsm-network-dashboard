/* blocked.js — การ์ด "เครื่องที่บล็อก MAC แล้ว" (Project Infar)
   ข้อมูลจาก Agent v3.6+: snap.blockedMacs (FortiGate บล็อกที่ DHCP: reserved-address action=block)
   - แสดงทุกเครื่องที่บล็อก รวมเครื่องที่ไม่มีการใช้งานวันนี้
   - เตือนเครื่องที่โดนบล็อกแล้วแต่ยังใช้เน็ตได้ (IP เดิมยังไม่หมดอายุ) */
(() => {
  'use strict';
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtN = new Intl.NumberFormat('th-TH');
  const bytes = (v) => {
    let x = Math.max(0, Number(v) || 0); if (x < 1024) return `${x} B`;
    const u = ['KB', 'MB', 'GB', 'TB']; let i = -1;
    do { x /= 1024; i++; } while (x >= 1024 && i < u.length - 1);
    return `${x.toLocaleString('en-US', { maximumFractionDigits: x < 10 ? 2 : 1 })} ${u[i]}`;
  };
  const hhmm = (s) => String(s || '').slice(11, 16) || '—';
  const dayOf = (s) => String(s || '').slice(0, 10);
  const thaiShort = (iso) => {
    const d = new Date(`${dayOf(iso)}T00:00:00+07:00`);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' });
  };
  const isRandomMac = (m) => /^.[26ae]/i.test(String(m || ''));
  const ACTIVE_MIN = 10; // ใช้เน็ตภายใน 10 นาทีล่าสุด = ยังใช้อยู่
  const bkkMs = (s) => { const t = new Date(String(s || '').replace(' ', 'T') + '+07:00').getTime(); return Number.isNaN(t) ? NaN : t; };
  // สถานะของเครื่องที่บล็อก: ยังใช้เน็ตอยู่ / ไม่มีการใช้อินเทอร์เน็ตแล้ว
  function blockState(b, lastSeen, lastUpdated) {
    const ref = new Date(lastUpdated).getTime();
    const seen = bkkMs(lastSeen);
    const active = Boolean(b && b.traffic_after) && !Number.isNaN(seen) && !Number.isNaN(ref) && ref - seen <= ACTIVE_MIN * 60000;
    if (active) return { active: true, cls: 'bad', label: 'ยังใช้เน็ตอยู่', note: `ใช้ล่าสุด ${hhmm(lastSeen)}` };
    const note = b && b.traffic_after && !Number.isNaN(seen) ? `ใช้ล่าสุด ${hhmm(lastSeen)}` : (b && b.attempts ? `พยายามต่อล่าสุด ${hhmm(b.last)}` : '');
    return { active: false, cls: 'on', label: 'ไม่มีการใช้อินเทอร์เน็ตแล้ว', note };
  }
  window.rsmBlockState = blockState;

  function mount() {
    let card = document.getElementById('blockedCard');
    if (card) return card;
    const anchor = document.getElementById('devCount');
    const devCard = anchor && anchor.closest('.card');
    if (!devCard) return null;
    card = document.createElement('div');
    card.id = 'blockedCard';
    card.className = 'card s4 hidden';
    card.innerHTML = `
      <div class="card-head"><h2>🚫 เครื่องที่บล็อก MAC แล้ว</h2><span id="blockedCount" class="small muted"></span></div>
      <div id="blockedWarn" class="small" style="margin:4px 0 10px"></div>
      <div class="table-wrap"><table class="tbl">
        <thead><tr><th>เครื่อง / ผู้ใช้</th><th>MAC</th><th>บล็อกตั้งแต่</th><th class="num">พยายามต่อวันนี้</th><th>สถานะการใช้เน็ต</th></tr></thead>
        <tbody id="blockedRows"></tbody>
      </table></div>
      <div class="small muted" style="margin-top:8px">บล็อกด้วย DHCP บน FortiGate — เครื่องที่ได้ IP ไปก่อนบล็อกจะยังใช้เน็ตได้จนกว่า IP หมดอายุ ถ้าต้องการตัดทันทีให้ล้าง IP ของเครื่องนั้นในหน้า DHCP Monitor ของ FortiGate (หรือรีสตาร์ต Wi-Fi ของเครื่อง)</div>`;
    devCard.insertAdjacentElement('afterend', card);
    return card;
  }

  function render(snap) {
    const card = mount();
    if (!card) return;
    const rows = Array.isArray(snap && snap.blockedMacs) ? snap.blockedMacs : null;
    if (!rows || !rows.length) { card.classList.add('hidden'); return; }
    card.classList.remove('hidden');
    rows.forEach((r) => { r._st = blockState(r, r.last_seen, snap.lastUpdated); });
    const leaking = rows.filter((r) => r._st.active);
    document.getElementById('blockedCount').textContent = `${fmtN.format(rows.length)} เครื่อง`;
    document.getElementById('blockedWarn').innerHTML = leaking.length
      ? `<span class="tag bad">⚠️ ${fmtN.format(leaking.length)} เครื่องโดนบล็อกแล้วแต่ยังใช้เน็ตอยู่</span> <span class="muted">(IP เดิมยังไม่หมดอายุ)</span>`
      : '<span class="tag on">✓ ทุกเครื่องไม่มีการใช้อินเทอร์เน็ตแล้ว</span>';
    const order = (r) => (r._st.active ? 0 : r.traffic_after ? 1 : r.attempts ? 2 : 3);
    const list = [...rows].sort((a, b) => order(a) - order(b) || String(b.since).localeCompare(String(a.since)));
    document.getElementById('blockedRows').innerHTML = list.map((r) => {
      const name = r.owner_name || (r.hostnames && r.hostnames.find((h) => !/^[0-9a-f]{8}-/i.test(h))) || (isRandomMac(r.mac) ? 'ผู้ใช้งานไม่ระบุชื่อ (มือถือ)' : 'ไม่ทราบชื่อเครื่อง');
      const sub = [r.employee_id, (r.ips || [])[0]].filter(Boolean).join(' · ');
      const sinceTxt = dayOf(r.since) === dayOf(snap.lastUpdated || snap.date) || dayOf(r.since) === String(snap.date) ? hhmm(r.since) : `${thaiShort(r.since)} ${hhmm(r.since)}`;
      const st = r._st;
      const used = r.traffic_after && r.bytes ? ` · หลังบล็อกใช้ไป ${bytes(r.bytes)}` : '';
      const status = `<span class="tag ${st.cls}">${st.active ? '' : '✓ '}${st.label}</span>${st.note || used ? ` <span class="small muted">${esc(st.note)}${st.active ? ` · ${bytes(r.bytes)}` : used}</span>` : ''}`;
      return `<tr><td><div class="who"><b class="${r.owner_name ? '' : 'unk'}">${esc(name)}</b><span class="small muted">${esc(sub)}</span></div></td>
        <td class="mono small">${esc(r.mac)}</td><td class="small">${esc(sinceTxt)}${r.source === 'dhcp-log' ? '<div class="faint small">(เห็นครั้งแรกใน log)</div>' : ''}</td>
        <td class="num">${r.attempts ? fmtN.format(r.attempts) : '—'}</td><td>${status}</td></tr>`;
    }).join('');
  }

  window.addEventListener('rsm:snap', (e) => { try { render(e.detail); } catch (err) { console.warn('blocked.js', err); } });
})();
