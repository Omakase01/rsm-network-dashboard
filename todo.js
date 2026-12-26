/* todo.js — "ต้องจัดการวันนี้" + เทียบกับวันก่อน (ไฟล์เสริม Project Infar)
   ใช้ข้อมูลจาก snapshot (Agent v3.7.0+: devices[].first_seen_day, history.days) และเกณฑ์ของ app.js ผ่าน window.rsmApp
   - การ์ด #todoCard บนหน้าภาพรวม: บล็อก MAC แต่ยังใช้เน็ต / เครื่องใหม่วันนี้ / ใช้แอปไม่เกี่ยวกับงาน / การเชื่อมต่อผิดปกติ
   - การ์ดยอดรวม: เทียบกับค่าเฉลี่ย 7 วันทำงานและวันทำงานก่อนหน้า ณ เวลาเดียวกัน + กราฟแท่ง 7 วัน */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const GB = 1024 ** 3;
  const fmtB = (b) => (window.rsmApp ? window.rsmApp.bytes(b) : `${(b / GB).toFixed(1)} GB`);
  const hhmm = (s) => String(s || '').slice(11, 16) || String(s || '').slice(0, 5);
  const DOW = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
  const dayName = (iso) => { const d = new Date(`${iso}T12:00:00+07:00`); return Number.isNaN(d.getTime()) ? iso : `${DOW[d.getUTCDay()]} ${Number(String(iso).slice(8, 10))}`; };

  const css = document.createElement('style');
  css.textContent = `
.todo .todo-list{display:flex;flex-direction:column;gap:8px}
.todo-item{display:flex;align-items:center;gap:14px;width:100%;text-align:left;font:inherit;color:var(--text);background:var(--surface2);border:0;border-radius:18px;padding:12px 16px;min-height:56px;cursor:pointer}
.todo-item:hover{background:var(--surface3)}
.todo-item .ti-dot{width:12px;height:12px;border-radius:50%;flex:none}
.todo-item .ti-main{flex:1;min-width:0}
.todo-item .ti-title{font-weight:600;font-size:15px}
.todo-item .ti-sub{font-size:13px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.todo-item .ti-go{flex:none;font-size:13px;font-weight:600;color:var(--link);white-space:nowrap}
.todo-ok{display:flex;align-items:center;gap:10px;padding:14px 16px;border-radius:18px;background:var(--good-soft);color:var(--good);font-weight:600}
.cmp-box{margin-top:12px;display:flex;flex-direction:column;gap:10px}
.cmp-line{font-size:14px;color:#2A3F6E;line-height:1.5}
.cmp-line b{font-weight:700;color:#1E1B2E}
.cmp-bars{display:flex;align-items:flex-end;gap:6px;height:64px}
.cmp-bars div{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:4px;height:100%;min-width:0}
.cmp-bars i{display:block;width:100%;max-width:26px;border-radius:6px;background:rgba(59,91,219,.35)}
.cmp-bars i.today{background:#3B5BDB}
.cmp-bars span{font-size:10.5px;color:#2A3F6E;white-space:nowrap}
.kpi-ctx{font-size:12.5px;opacity:.85}
.tag.new{background:#DCE8FF;color:#1E3A8A}`;
  document.head.appendChild(css);

  function sameTimeTotal(day, H, frac) {
    let sum = 0;
    const h = day.h || {};
    Object.keys(h).forEach((k) => { const hr = Number(k); if (hr < H) sum += h[k]; else if (hr === H) sum += h[k] * frac; });
    return sum;
  }

  function compare(snap) {
    const hero = document.querySelector('#viewLive .card.hero');
    const days = ((snap.history || {}).days || []).filter((d) => d.bytes > 0);
    let box = $('heroCompare');
    if (!hero || !days.length) { if (box) box.remove(); return; }
    if (!box) {
      box = document.createElement('div'); box.id = 'heroCompare'; box.className = 'cmp-box';
      const sub = $('kBytesSub'); (sub ? sub.parentElement : hero).appendChild(box);
    }
    const end = String(snap.end || '17:00:00');
    const H = Number(end.slice(0, 2)); const frac = Number(end.slice(3, 5)) / 60;
    const last7 = days.slice(-7);
    const avg = last7.reduce((s, d) => s + sameTimeTotal(d, H, frac), 0) / last7.length;
    const prev = days[days.length - 1];
    const prevSame = sameTimeTotal(prev, H, frac);
    const today = Number(snap.bytes) || 0;
    const pct = avg ? Math.round((today / avg - 1) * 100) : 0;
    const arrow = pct >= 0 ? '▲' : '▼';
    const lines = [];
    if (avg) lines.push(`<div class="cmp-line"><b>${arrow} ${Math.abs(pct)}%</b> จากค่าเฉลี่ย 7 วันทำงาน ณ เวลาเดียวกัน (${esc(end.slice(0, 5))} น. · เฉลี่ย ${esc(fmtB(avg))})</div>`);
    lines.push(`<div class="cmp-line">${esc(dayName(prev.date))} ณ เวลาเดียวกัน <b>${esc(fmtB(prevSame))}</b> · ทั้งวัน ${esc(fmtB(prev.bytes))}</div>`);
    const bars = [...last7.map((d) => ({ label: dayName(d.date), v: d.bytes, today: false })), { label: 'วันนี้', v: today, today: true }];
    const max = Math.max(...bars.map((b) => b.v), 1);
    box.innerHTML = lines.join('') + `<div class="cmp-bars" role="img" aria-label="ปริมาณใช้งาน 7 วันทำงานล่าสุดเทียบกับวันนี้">${bars.map((b) => `<div title="${esc(b.label)} · ${esc(fmtB(b.v))}"><i class="${b.today ? 'today' : ''}" style="height:${Math.max(4, b.v / max * 46).toFixed(0)}px"></i><span>${esc(b.label)}</span></div>`).join('')}</div>`;

    // บริบทในกล่องจำนวนเครื่อง และกล่องไม่เกี่ยวกับงาน
    const avgDev = Math.round(last7.reduce((s, d) => s + (d.devices || 0), 0) / last7.length);
    const put = (anchorId, id, text) => {
      const a = $(anchorId); if (!a) return;
      let el = $(id);
      if (!el) { el = document.createElement('div'); el.id = id; el.className = 'sub kpi-ctx'; a.insertAdjacentElement('afterend', el); }
      el.textContent = text;
    };
    put('kDevicesSub', 'ctxDevices', `ปกติวันละประมาณ ${avgDev} เครื่อง`);
    const avgNw = last7.reduce((s, d) => s + (d.nonwork || 0), 0) / last7.length;
    put('kOffSub', 'ctxNw', `แอปไม่เกี่ยวกับงาน: ${dayName(prev.date)} ทั้งวัน ${fmtB(prev.nonwork || 0)} · เฉลี่ยวันละ ${fmtB(avgNw)}`);
  }

  function goDevices(opts) {
    if (window.rsmNav) window.rsmNav.go('devices'); else location.hash = '#devices';
    setTimeout(() => {
      const si = $('searchInput');
      if (opts.search != null && si) { si.value = opts.search; si.dispatchEvent(new Event('input', { bubbles: true })); }
      if (opts.filter) {
        if (si && opts.search == null && si.value) { si.value = ''; si.dispatchEvent(new Event('input', { bubbles: true })); }
        const chip = document.querySelector(`#chips [data-filter="${opts.filter}"]`); if (chip) chip.click();
      }
    }, 60);
  }

  function todo(snap) {
    const A = window.rsmApp;
    const bento = document.querySelector('#viewLive .bento');
    if (!A || !bento) return;
    let card = $('todoCard');
    if (!card) {
      card = document.createElement('div'); card.id = 'todoCard'; card.className = 'card s4 todo';
      card.innerHTML = '<div class="card-head"><h2>ต้องจัดการวันนี้</h2><span id="todoNote" class="small muted"></span></div><div id="todoList" class="todo-list"></div>';
      const after = bento.querySelector(':scope > .kpi.blue') || bento.querySelector(':scope > .kpi:last-of-type');
      if (after) after.insertAdjacentElement('afterend', card); else bento.prepend(card);
      card.addEventListener('click', (e) => {
        const b = e.target.closest('[data-act]'); if (!b) return;
        const act = b.dataset.act;
        if (act === 'blocked') { if (window.rsmNav) window.rsmNav.go('blocked'); else location.hash = '#blocked'; }
        else if (act === 'mac') goDevices({ search: b.dataset.mac });
        else goDevices({ filter: act });
      });
    }
    const devs = (snap.devices || []).filter((d) => A.isInternal(d));
    const items = [];
    // 1) บล็อก MAC แล้วแต่ยังใช้เน็ต
    const bl = Array.isArray(snap.blockedMacs) ? snap.blockedMacs : [];
    const active = window.rsmBlockState ? bl.filter((b) => window.rsmBlockState(b, b.last_seen, snap.lastUpdated).active) : [];
    if (active.length) items.push({ color: '#DC2626', act: 'blocked', title: `บล็อก MAC แล้วแต่ยังใช้เน็ตอยู่ ${active.length} เครื่อง`, sub: active.slice(0, 3).map((b) => `${b.mac}${(b.ips || [])[0] ? ' (' + b.ips[0] + ')' : ''}`).join(' · ') + ' — ตั้ง policy DENY ตาม MAC เพื่อตัดทันที', go: 'ดูเครื่องที่บล็อก' });
    // 2) เครื่องใหม่วันนี้ (แยกบรรทัดต่อเครื่อง สูงสุด 5)
    const hasHist = devs.some((d) => d.first_seen_day);
    const fresh = devs.filter((d) => d.first_seen_day === String(snap.date)).sort((a, b) => String(a.first_seen).localeCompare(String(b.first_seen)));
    fresh.slice(0, 5).forEach((d) => {
      const w = A.who(d);
      items.push({ color: '#3B5BDB', act: 'mac', mac: d.mac, title: `เครื่องใหม่: ${w.title}`, sub: `${d.mac} · ${(d.ips || [])[0] || ''} · เห็นครั้งแรก ${hhmm(d.first_seen)} น. · ใช้ไป ${fmtB(d.bytes || 0)}${w.name ? '' : ' · ยังไม่ผูกชื่อพนักงาน'}`, go: 'ดูเครื่องนี้' });
    });
    if (fresh.length > 5) items.push({ color: '#3B5BDB', act: 'newdev', title: `เครื่องใหม่อีก ${fresh.length - 5} เครื่อง`, sub: 'ไม่เคยเห็นในเครือข่ายมาก่อน', go: 'ดูทั้งหมด' });
    // 3) ใช้แอปไม่เกี่ยวกับงาน
    const nw = devs.filter((d) => A.isNw(d)).sort((a, b) => (b.nonwork_bytes || 0) - (a.nonwork_bytes || 0));
    if (nw.length) items.push({ color: '#E8590C', act: 'nonwork', title: `ใช้แอปไม่เกี่ยวกับงาน ${nw.length} เครื่อง`, sub: nw.slice(0, 3).map((d) => `${A.who(d).title} ${fmtB(d.nonwork_bytes || 0)}`).join(' · '), go: 'ดูรายชื่อ' });
    // 4) การเชื่อมต่อผิดปกติ
    const an = devs.filter((d) => A.anomaly(d));
    if (an.length) items.push({ color: '#7C3AED', act: 'anomaly', title: `การเชื่อมต่อผิดปกติ ${an.length} เครื่อง`, sub: an.slice(0, 3).map((d) => A.who(d).title).join(' · ') + ' — อาจเป็นโปรแกรมแปลกปลอม ควรตรวจเครื่อง', go: 'ดูเครื่อง' });

    $('todoNote').textContent = hasHist ? `ข้อมูลถึง ${String(snap.end || '').slice(0, 5)} น. · กดแต่ละบรรทัดเพื่อไปที่เครื่องนั้น` : 'เครื่องใหม่จะแสดงเมื่อ Agent เป็นเวอร์ชัน 3.7.0 ขึ้นไป';
    $('todoList').innerHTML = items.length
      ? items.map((it) => `<button type="button" class="todo-item" data-act="${esc(it.act)}"${it.mac ? ` data-mac="${esc(it.mac)}"` : ''}><span class="ti-dot" style="background:${it.color}"></span><span class="ti-main"><span class="ti-title" style="display:block">${esc(it.title)}</span><span class="ti-sub" style="display:block">${esc(it.sub)}</span></span><span class="ti-go">${esc(it.go)} →</span></button>`).join('')
      : '<div class="todo-ok">✓ วันนี้ยังไม่มีเรื่องต้องจัดการ</div>';
  }

  window.addEventListener('rsm:snap', (e) => setTimeout(() => {
    const snap = e.detail || {};
    try { todo(snap); } catch (err) { console.warn('todo', err); }
    try { compare(snap); } catch (err) { console.warn('compare', err); }
  }, 40));
})();
