/* RSM Network — ปุ่ม "ดาวน์โหลดเป็นรูปภาพ (ทุกเครื่อง)" ในการ์ด "พนักงานและอุปกรณ์" (ไฟล์เสริม ไม่แก้ app.js)
   - กางตารางให้แสดงครบทุกเครื่อง (ตามตัวกรอง / การค้นหา) แล้วจัดหน้าใหม่เป็นภาพรวม: สรุปตัวเลข + อันดับเครื่องเรียงตามปริมาณ พร้อมแถบเทียบ
   - ใช้ html2canvas จาก cdnjs (โหลดเมื่อกดปุ่มครั้งแรก)
   ต้องโหลดหลัง app.js หรือก่อนก็ได้ (รอ DOM พร้อมก่อนค่อยติดปุ่ม) */
(() => {
  'use strict';
  const H2C_URL = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
  const $ = (id) => document.getElementById(id);
  const bkkDate = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  const pad = (v) => String(v).padStart(2, '0');

  let h2cPromise = null;
  function loadH2C() {
    if (window.html2canvas) return Promise.resolve(window.html2canvas);
    if (!h2cPromise) {
      h2cPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = H2C_URL; s.async = true; s.crossOrigin = 'anonymous';
        s.onload = () => (window.html2canvas ? resolve(window.html2canvas) : reject(new Error('โหลดตัวสร้างภาพไม่สำเร็จ')));
        s.onerror = () => { h2cPromise = null; reject(new Error('โหลดตัวสร้างภาพไม่สำเร็จ (ตรวจการเชื่อมต่ออินเทอร์เน็ต)')); };
        document.head.appendChild(s);
      });
    }
    return h2cPromise;
  }

  // กดปุ่ม "แสดงเพิ่ม" ของ app.js จนครบทุกเครื่อง
  function expandAll() {
    for (let i = 0; i < 200; i++) {
      const more = $('devRows') && $('devRows').querySelector('[data-more]');
      if (!more) return;
      more.click();
    }
  }

  function thaiDateLong(iso) {
    const d = new Date(`${iso}T00:00:00+07:00`);
    return Number.isNaN(d.getTime()) ? iso
      : d.toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' });
  }

  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const UNIT = { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3, TB: 1024 ** 4 };
  const parseBytes = (t) => { const m = String(t).replace(/,/g, '').match(/([\d.]+)\s*(TB|GB|MB|KB|B)/); return m ? parseFloat(m[1]) * UNIT[m[2]] : 0; };
  const fmtBytes = (x) => {
    x = Math.max(0, x || 0); if (x < 1024) return `${Math.round(x)} B`;
    const u = ['KB', 'MB', 'GB', 'TB']; let i = -1;
    do { x /= 1024; i++; } while (x >= 1024 && i < u.length - 1);
    return `${x.toLocaleString('en-US', { maximumFractionDigits: x < 10 ? 2 : 1 })} ${u[i]}`;
  };
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');

  // อ่านข้อมูลจากตารางที่ app.js แสดง (ชื่อ / ประเภทเครื่องถูกแปลงไว้แล้ว)
  function readRows() {
    return [...$('devRows').querySelectorAll('tr[data-key]')].map((tr) => {
      const td = tr.children;
      const who = td[0];
      const tags = [...td[3].querySelectorAll('.tag')].map((t) => ({ cls: t.className, text: txt(t) }));
      const usageText = txt(td[2].querySelector('b'));
      return {
        title: txt(who.querySelector('b')),
        unknown: !!who.querySelector('b.unk'),
        id: txt(who.querySelector('.tag.id')),
        sub: txt(who.querySelector('.small')).replace(txt(who.querySelector('.tag.id')), '').trim(),
        ip: txt(td[1].querySelector('.mono')),
        mac: txt(td[1].querySelector('.faint')),
        bytes: parseBytes(usageText),
        online: tags.some((t) => /\bon\b/.test(t.cls)),
        tags: tags.filter((t) => !/\bon\b/.test(t.cls)),
        last: txt(td[4]),
      };
    });
  }

  function buildSheet(rows, meta) {
    const total = rows.reduce((s, r) => s + r.bytes, 0);
    const max = Math.max(1, ...rows.map((r) => r.bytes));
    const online = rows.filter((r) => r.online).length;
    const named = rows.filter((r) => !r.unknown).length;
    const top = rows[0];
    const C = { ink: '#1f2937', mute: '#6b7280', faint: '#9ca3af', line: '#e5e7eb', zebra: '#f9fafb', accent: '#2563eb', top: '#ea580c' };
    const tagStyle = (cls) => /\bbad\b/.test(cls) ? 'background:#fee2e2;color:#b91c1c'
      : /\bnw\b/.test(cls) ? 'background:#ffedd5;color:#c2410c'
      : /\boff\b/.test(cls) ? 'background:#ede9fe;color:#6d28d9' : 'background:#f3f4f6;color:#374151';
    const kpi = (label, value, sub) => `<div style="flex:1;border:1px solid ${C.line};border-radius:14px;padding:14px 18px;background:#fff">
        <div style="font-size:13px;color:${C.mute}">${label}</div>
        <div style="font-size:26px;font-weight:700;color:${C.ink};margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${value}</div>
        ${sub ? `<div style="font-size:12px;color:${C.faint};margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${sub}</div>` : ''}</div>`;
    const row = (r, i) => {
      const pct = total ? r.bytes / total * 100 : 0;
      const w = Math.max(0.6, r.bytes / max * 100);
      const isTop = i < 3;
      const sub = [r.id, r.sub || (r.unknown ? 'ยังไม่ผูกชื่อพนักงาน' : '')].filter(Boolean).join(' · ');
      const tags = r.tags.map((t) => `<span style="display:inline-block;font-size:11px;padding:2px 8px;border-radius:999px;margin:0 4px 3px 0;white-space:nowrap;${tagStyle(t.cls)}">${esc(t.text)}</span>`).join('');
      return `<div style="display:grid;grid-template-columns:44px 300px 1fr 150px;align-items:center;gap:14px;padding:9px 16px;background:${i % 2 ? C.zebra : '#fff'};border-top:1px solid ${i && i % 10 === 0 ? '#d1d5db' : C.line}">
        <div style="font-size:15px;font-weight:700;color:${isTop ? C.top : C.faint};text-align:right">${i + 1}</div>
        <div style="min-width:0">
          <div style="font-size:15px;font-weight:600;color:${r.unknown ? C.mute : C.ink};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${r.online ? '<span style="color:#16a34a">●</span> ' : ''}${esc(r.title)}</div>
          <div style="font-size:12px;color:${C.faint};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sub)}${sub ? ' · ' : ''}${esc(r.ip)}</div>
        </div>
        <div style="min-width:0">
          <div style="height:14px;background:#eef2f7;border-radius:7px;overflow:hidden"><div style="height:100%;width:${w.toFixed(1)}%;background:${isTop ? C.top : C.accent};border-radius:7px"></div></div>
          ${tags ? `<div style="margin-top:5px;line-height:1">${tags}</div>` : ''}
        </div>
        <div style="text-align:right">
          <div style="font-size:16px;font-weight:700;color:${C.ink}">${fmtBytes(r.bytes)}</div>
          <div style="font-size:12px;color:${C.faint}">${pct >= 0.1 ? pct.toFixed(1) : '<0.1'}% ของทั้งหมด</div>
        </div></div>`;
    };
    return `<div style="font-family:inherit;color:${C.ink};background:#f3f4f6;padding:28px;width:1100px;box-sizing:border-box">
      <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:18px">
        <div><div style="font-size:26px;font-weight:700">ภาพรวมการใช้อินเทอร์เน็ตรายเครื่อง</div>
          <div style="font-size:14px;color:${C.mute};margin-top:4px">${esc(meta.dateText)}${meta.extra ? ` · ${esc(meta.extra)}` : ''}</div></div>
        <div style="font-size:12px;color:${C.mute};text-align:right">RSM Network · ข้อมูลจาก FortiGate<br>บันทึกภาพ ${esc(meta.made)} น.</div>
      </div>
      <div style="display:flex;gap:12px;margin-bottom:18px">
        ${kpi('จำนวนเครื่อง', `${rows.length} เครื่อง`, `ระบุชื่อแล้ว ${named} · ยังไม่ระบุ ${rows.length - named}`)}
        ${kpi('ใช้รวมทั้งหมด', fmtBytes(total), `เฉลี่ย ${fmtBytes(rows.length ? total / rows.length : 0)} ต่อเครื่อง`)}
        ${kpi('ใช้มากที่สุด', top ? esc(top.title) : '—', top ? `${fmtBytes(top.bytes)} · ${total ? (top.bytes / total * 100).toFixed(1) : 0}% ของทั้งหมด` : '')}
        ${kpi('ออนไลน์ตอนนี้', `${online} เครื่อง`, '')}
      </div>
      <div style="background:#fff;border:1px solid ${C.line};border-radius:16px;overflow:hidden">
        <div style="display:grid;grid-template-columns:44px 300px 1fr 150px;gap:14px;padding:10px 16px;background:#f9fafb;font-size:12px;font-weight:600;color:${C.mute}">
          <div style="text-align:right">อันดับ</div><div>เครื่อง / ผู้ใช้</div><div>ปริมาณเทียบกับเครื่องที่ใช้มากที่สุด</div><div style="text-align:right">ใช้งานวันนี้</div></div>
        ${rows.map(row).join('')}
      </div>
      <div style="font-size:12px;color:${C.mute};margin-top:12px;line-height:1.6">
        เรียงจากใช้มากไปน้อย · แถบสีส้ม = 3 อันดับแรก · <span style="color:#16a34a">●</span> = ออนไลน์ตอนบันทึกภาพ ·
        ป้าย: <span style="color:#c2410c">ไม่เกี่ยวกับงาน</span> / <span style="color:#6d28d9">นอกเวลา</span> / <span style="color:#b91c1c">ผิดปกติ หรือ บล็อก</span>
      </div></div>`;
  }

  async function exportImage(btn) {
    const label = btn.textContent;
    btn.disabled = true; btn.textContent = 'กำลังสร้างภาพ…';
    let holder = null;
    try {
      const html2canvas = await loadH2C();
      expandAll();
      const card = btn.closest('.card');
      const rows = readRows().sort((x, y) => y.bytes - x.bytes);
      if (!rows.length) throw new Error('ยังไม่มีข้อมูลเครื่องให้บันทึก');

      const date = ($('dateInput') && $('dateInput').value) || bkkDate();
      const now = new Date(Date.now() + 7 * 3600e3);
      const made = `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}`;
      const filterBtn = card && card.querySelector('#chips [aria-pressed="true"], #chips .on, #chips .active');
      const filterText = filterBtn ? [...filterBtn.childNodes].map((x) => x.textContent.trim()).filter(Boolean).join(' ') : '';
      const search = ($('searchInput') && $('searchInput').value.trim()) || '';
      const extra = [filterText && !/^ทั้งหมด/.test(filterText) ? `ตัวกรอง: ${filterText}` : '', search ? `ค้นหา: "${search}"` : ''].filter(Boolean).join(' · ');

      holder = document.createElement('div');
      holder.style.cssText = 'position:fixed;left:-20000px;top:0;';
      holder.innerHTML = buildSheet(rows, { dateText: thaiDateLong(date), made, extra });
      document.body.appendChild(holder);
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const sheet = holder.firstElementChild;

      const scale = sheet.scrollHeight > 6000 ? 1.5 : 2; // กันภาพใหญ่เกินขีดจำกัดของ canvas
      const canvas = await html2canvas(sheet, { backgroundColor: '#f3f4f6', scale, useCORS: true, logging: false,
        windowWidth: Math.max(document.documentElement.clientWidth, 1280) });
      const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
      if (!blob) throw new Error('สร้างภาพไม่สำเร็จ');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `devices-internet_${date}_${made.replace(':', '')}.png`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch (err) {
      alert(err.message || 'สร้างภาพไม่สำเร็จ');
    } finally {
      if (holder) holder.remove();
      btn.disabled = false; btn.textContent = label;
    }
  }

  function mount() {
    const count = $('devCount');
    if (!count || $('deviceImageBtn')) return;
    const btn = document.createElement('button');
    btn.id = 'deviceImageBtn'; btn.type = 'button'; btn.className = 'btn';
    btn.textContent = 'ดาวน์โหลดภาพรวม (ทุกเครื่อง)';
    btn.title = 'บันทึกภาพรวมการใช้เน็ตทุกเครื่อง เรียงจากใช้มากไปน้อย เป็นไฟล์ PNG (ตามตัวกรอง / การค้นหาที่เลือกอยู่)';
    btn.style.marginLeft = '12px';
    btn.addEventListener('click', () => exportImage(btn));
    const wrapRight = document.createElement('span');
    wrapRight.style.cssText = 'display:inline-flex;align-items:center;gap:8px';
    count.parentNode.insertBefore(wrapRight, count);
    wrapRight.appendChild(count);
    wrapRight.appendChild(btn);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
