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
      <div class="card-head"><h2>🚫 เครื่องที่บล็อก MAC แล้ว</h2><span style="display:inline-flex;align-items:center;gap:8px"><span id="blockedCount" class="small muted"></span><button id="blockedImageBtn" type="button" class="btn" title="บันทึกรายการเครื่องที่บล็อก MAC พร้อมสถานะการใช้เน็ต เป็นไฟล์ PNG">ดาวน์โหลดภาพ</button></span></div>
      <div id="blockedWarn" class="small" style="margin:4px 0 10px"></div>
      <div class="table-wrap"><table class="tbl">
        <thead><tr><th>เครื่อง / ผู้ใช้</th><th>MAC</th><th>บล็อกตั้งแต่</th><th class="num">พยายามต่อวันนี้</th><th>สถานะการใช้เน็ต</th></tr></thead>
        <tbody id="blockedRows"></tbody>
      </table></div>
      <div class="small muted" style="margin-top:8px">บล็อกด้วย DHCP บน FortiGate — เครื่องที่ได้ IP ไปก่อนบล็อกจะยังใช้เน็ตได้จนกว่า IP หมดอายุ ถ้าต้องการตัดทันทีให้ล้าง IP ของเครื่องนั้นในหน้า DHCP Monitor ของ FortiGate (หรือรีสตาร์ต Wi-Fi ของเครื่อง)</div>`;
    devCard.insertAdjacentElement('afterend', card);
    card.querySelector('#blockedImageBtn').addEventListener('click', (e) => exportImage(e.currentTarget));
    return card;
  }

  let last = null; // { snap, list } ที่แสดงล่าสุด ใช้สร้างภาพ
  const nameOf = (r) => r.owner_name || (r.hostnames && r.hostnames.find((h) => !/^[0-9a-f]{8}-/i.test(h))) || (isRandomMac(r.mac) ? 'ผู้ใช้งานไม่ระบุชื่อ (มือถือ)' : 'ไม่ทราบชื่อเครื่อง');
  const sinceText = (r, snap) => (dayOf(r.since) === String(snap.date) ? hhmm(r.since) : `${thaiShort(r.since)} ${hhmm(r.since)}`);

  // ---------- ดาวน์โหลดภาพ (html2canvas จาก cdnjs เหมือนภาพรวมเครื่อง) ----------
  const H2C_URL = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
  let h2c = null;
  function loadH2C() {
    if (window.html2canvas) return Promise.resolve(window.html2canvas);
    if (!h2c) {
      h2c = new Promise((resolve, reject) => {
        const sc = document.createElement('script'); sc.src = H2C_URL; sc.async = true; sc.crossOrigin = 'anonymous';
        sc.onload = () => (window.html2canvas ? resolve(window.html2canvas) : reject(new Error('โหลดตัวสร้างภาพไม่สำเร็จ')));
        sc.onerror = () => { h2c = null; reject(new Error('โหลดตัวสร้างภาพไม่สำเร็จ (ตรวจการเชื่อมต่ออินเทอร์เน็ต)')); };
        document.head.appendChild(sc);
      });
    }
    return h2c;
  }
  const pad = (v) => String(v).padStart(2, '0');
  function thaiDateLong(iso) {
    const d = new Date(`${iso}T00:00:00+07:00`);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' });
  }

  function buildSheet(snap, list, made) {
    const C = { ink: '#1f2937', mute: '#6b7280', faint: '#9ca3af', line: '#eceef2', zebra: '#f9fafb', red: '#dc2626', green: '#15803d' };
    const active = list.filter((r) => r._st.active);
    const usedAfter = list.filter((r) => r.traffic_after);
    const tried = list.filter((r) => r.attempts > 0);
    const kpi = (label, value, sub, color) => `<div style="flex:1;min-width:0;border:1px solid #e5e7eb;border-radius:12px;padding:10px 14px;background:#fff">
      <div style="font-size:12px;color:${C.mute}">${label}</div>
      <div style="font-size:21px;font-weight:700;color:${color || C.ink}">${value}</div>
      ${sub ? `<div style="font-size:11px;color:${C.faint}">${sub}</div>` : ''}</div>`;
    const pill = (st) => st.active
      ? `<span style="font-size:12px;font-weight:700;padding:2px 9px;border-radius:999px;background:#fee2e2;color:${C.red};white-space:nowrap">⚠️ ยังใช้เน็ตอยู่</span>`
      : `<span style="font-size:12px;font-weight:700;padding:2px 9px;border-radius:999px;background:#dcfce7;color:${C.green};white-space:nowrap">✓ ไม่มีการใช้อินเทอร์เน็ตแล้ว</span>`;
    const th = (t, al) => `<th style="text-align:${al || 'left'};padding:8px 12px;font-size:12px;font-weight:600;color:${C.mute};background:#f3f4f6;white-space:nowrap">${t}</th>`;
    const rows = list.map((r, i) => {
      const sub = [r.employee_id, (r.ips || [])[0]].filter(Boolean).join(' · ');
      const after = r.traffic_after && r.bytes ? `หลังบล็อกใช้ไป ${bytes(r.bytes)}` : '';
      const note = [r._st.note, r._st.active ? bytes(r.bytes) : after].filter(Boolean).join(' · ');
      const td = `padding:8px 12px;border-top:1px solid ${C.line};vertical-align:middle`;
      return `<tr style="background:${i % 2 ? C.zebra : '#fff'}">
        <td style="${td};font-size:12px;color:${C.faint};text-align:right">${i + 1}</td>
        <td style="${td}"><div style="font-size:13px;font-weight:600;color:${r.owner_name ? C.ink : C.mute}">${esc(nameOf(r))}</div>${sub ? `<div style="font-size:11px;color:${C.faint}">${esc(sub)}</div>` : ''}</td>
        <td style="${td};font-family:ui-monospace,Consolas,monospace;font-size:12px">${esc(r.mac)}</td>
        <td style="${td};font-size:12px;white-space:nowrap">${esc(sinceText(r, snap))}${r.source === 'dhcp-log' ? `<div style="font-size:10px;color:${C.faint}">(เห็นครั้งแรกใน log)</div>` : ''}</td>
        <td style="${td};font-size:12px;text-align:right">${r.attempts ? fmtN.format(r.attempts) : '—'}</td>
        <td style="${td}">${pill(r._st)}${note ? `<div style="font-size:11px;color:${C.mute};margin-top:3px">${esc(note)}</div>` : ''}</td></tr>`;
    }).join('');
    return `<div style="font-family:inherit;color:${C.ink};background:#f3f4f6;padding:22px 28px;width:1100px;box-sizing:border-box">
      <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:12px">
        <div><div style="font-size:22px;font-weight:700">🚫 เครื่องที่บล็อก MAC แล้ว</div>
          <div style="font-size:13px;color:${C.mute};margin-top:2px">${esc(thaiDateLong(snap.date))}</div></div>
        <div style="font-size:11px;color:${C.mute};text-align:right">RSM Network · ข้อมูลจาก FortiGate<br>บันทึกภาพ ${esc(made)} น.</div>
      </div>
      <div style="display:flex;gap:10px;margin-bottom:12px">
        ${kpi('เครื่องที่บล็อก', `${list.length} เครื่อง`, '')}
        ${kpi('ไม่มีการใช้อินเทอร์เน็ตแล้ว', `${list.length - active.length} เครื่อง`, '', C.green)}
        ${kpi('ยังใช้เน็ตอยู่', `${active.length} เครื่อง`, active.length ? 'IP เดิมยังไม่หมดอายุ' : 'ตัดได้ครบทุกเครื่อง', active.length ? C.red : C.green)}
        ${kpi('ใช้เน็ตหลังบล็อก (วันนี้)', `${usedAfter.length} เครื่อง`, usedAfter.length ? `รวม ${bytes(usedAfter.reduce((a, r) => a + (Number(r.bytes) || 0), 0))}` : '')}
        ${kpi('พยายามต่อเน็ตวันนี้', `${tried.length} เครื่อง`, tried.length ? `รวม ${fmtN.format(tried.reduce((a, r) => a + r.attempts, 0))} ครั้ง` : '')}
      </div>
      <div style="background:#fff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
        <table style="width:100%;border-collapse:collapse">
          <thead><tr>${th('#', 'right')}${th('เครื่อง / ผู้ใช้')}${th('MAC')}${th('บล็อกตั้งแต่')}${th('พยายามต่อวันนี้', 'right')}${th('สถานะการใช้เน็ต')}</tr></thead>
          <tbody>${rows}</tbody></table></div>
      <div style="font-size:11px;color:${C.mute};margin-top:10px">บล็อกด้วย DHCP บน FortiGate · <span style="color:${C.green};font-weight:700">ไม่มีการใช้อินเทอร์เน็ตแล้ว</span> = ไม่พบการใช้เน็ตใน 10 นาทีล่าสุด · <span style="color:${C.red};font-weight:700">ยังใช้เน็ตอยู่</span> = ได้ IP ไปก่อนบล็อก ใช้ได้จนกว่า IP หมดอายุ (ตัดทันทีได้โดยล้าง IP ในหน้า DHCP Monitor ของ FortiGate)</div>
    </div>`;
  }

  async function exportImage(btn) {
    if (!last || !last.list.length) { alert('ยังไม่มีเครื่องที่บล็อก MAC'); return; }
    const label = btn.textContent; btn.disabled = true; btn.textContent = 'กำลังสร้างภาพ…';
    let holder = null;
    try {
      const html2canvas = await loadH2C();
      const now = new Date(Date.now() + 7 * 3600e3);
      const made = `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}`;
      holder = document.createElement('div');
      holder.style.cssText = 'position:fixed;left:-20000px;top:0;';
      holder.innerHTML = buildSheet(last.snap, last.list, made);
      document.body.appendChild(holder);
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const sheet = holder.firstElementChild;
      const canvas = await html2canvas(sheet, { backgroundColor: '#f3f4f6', scale: sheet.scrollHeight > 3000 ? 1.5 : 2, useCORS: true, logging: false, windowWidth: 1280 });
      const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
      if (!blob) throw new Error('สร้างภาพไม่สำเร็จ');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `blocked-mac_${last.snap.date}_${made.replace(':', '')}.png`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch (err) {
      alert(err.message || 'สร้างภาพไม่สำเร็จ');
    } finally {
      if (holder) holder.remove();
      btn.disabled = false; btn.textContent = label;
    }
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
    last = { snap, list };
    document.getElementById('blockedRows').innerHTML = list.map((r) => {
      const name = r.owner_name || (r.hostnames && r.hostnames.find((h) => !/^[0-9a-f]{8}-/i.test(h))) || (isRandomMac(r.mac) ? 'ผู้ใช้งานไม่ระบุชื่อ (มือถือ)' : 'ไม่ทราบชื่อเครื่อง');
      const sub = [r.employee_id, (r.ips || [])[0]].filter(Boolean).join(' · ');
      const sinceTxt = dayOf(r.since) === dayOf(snap.lastUpdated || snap.date) || dayOf(r.since) === String(snap.date) ? hhmm(r.since) : `${thaiShort(r.since)} ${hhmm(r.since)}`;
      const st = r._st;
      const used = r.traffic_after && r.bytes ? ` · หลังบล็อกใช้ไป ${bytes(r.bytes)}` : '';
      const status = `<span class="tag ${st.cls}">${st.active ? '' : '✓ '}${st.label}</span>${st.note || used ? ` <span class="small muted">${esc(st.note)}${st.active ? ` · ${bytes(r.bytes)}` : used}</span>` : ''}`;
      return `<tr><td><div class="who"><b class="${r.owner_name ? '' : 'unk'}">${esc(name)}</b><span class="small muted">${esc(sub)}</span></div></td>
        <td class="mono small">${esc(r.mac)}<button type="button" class="copy-mac" data-copy-mac="${esc(r.mac)}" title="คัดลอก MAC ${esc(r.mac)}" aria-label="คัดลอก MAC"></button></td><td class="small">${esc(sinceTxt)}${r.source === 'dhcp-log' ? '<div class="faint small">(เห็นครั้งแรกใน log)</div>' : ''}</td>
        <td class="num">${r.attempts ? fmtN.format(r.attempts) : '—'}</td><td>${status}</td></tr>`;
    }).join('');
  }

  window.addEventListener('rsm:snap', (e) => { try { render(e.detail); } catch (err) { console.warn('blocked.js', err); } });
})();
