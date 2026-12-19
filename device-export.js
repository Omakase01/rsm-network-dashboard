/* RSM Network — ปุ่ม "ดาวน์โหลดเป็นรูปภาพ (ทุกเครื่อง)" ในการ์ด "พนักงานและอุปกรณ์" (ไฟล์เสริม ไม่แก้ app.js)
   - กางตารางให้แสดงครบทุกเครื่อง (ตามตัวกรอง / การค้นหา) แล้วจัดหน้าใหม่เป็นภาพรวม: สรุปตัวเลข + อันดับเครื่องเรียงตามปริมาณ พร้อมแถบเทียบ
   - ใช้ html2canvas จาก cdnjs (โหลดเมื่อกดปุ่มครั้งแรก)
   ต้องโหลดหลัง app.js หรือก่อนก็ได้ (รอ DOM พร้อมก่อนค่อยติดปุ่ม) */
(() => {
  'use strict';
  const NW_LIMIT = 10 * 1024 * 1024; // แสดงการใช้แอปไม่เกี่ยวกับงานเฉพาะเครื่องที่ใช้เกิน 10 MB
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
      // ป้ายชนิดเครื่อง (kinds.js) ไม่ใช่สถานะ — แยกออกมาแสดงเป็นข้อความ
      const kind = txt(td[3].querySelector('.tag.kd'));
      // ป้ายบนหน้าเว็บยาว → ย่อให้สั้นในภาพ (ภาพเดิม: "บล็อก N" = Web Filter)
      //  - "เว็บถูกบล็อก N" → "บล็อก N"
      //  - "🚫 บล็อก MAC แล้ว" + ป้ายสถานะ (.blk) → "บล็อก MAC" หรือ "บล็อก MAC · ยังใช้เน็ต"
      const raw = [...td[3].querySelectorAll('.tag')].filter((t) => !t.classList.contains('kd'));
      const blkActive = raw.some((t) => t.classList.contains('blk') && t.classList.contains('bad'));
      const tags = raw.filter((t) => !t.classList.contains('blk')).map((t) => {
        let text = txt(t);
        if (/บล็อก MAC/.test(text)) text = blkActive ? 'บล็อก MAC · ยังใช้เน็ต' : 'บล็อก MAC';
        else text = text.replace(/^เว็บถูกบล็อก/, 'บล็อก');
        return { cls: t.className + (/บล็อก MAC/.test(text) ? ' mac' : ''), text };
      });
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
        nw: tags.filter((t) => /\bnw\b/.test(t.cls)).reduce((m, t) => Math.max(m, parseBytes(t.text)), 0),
        tags: tags.filter((t) => !/\bon\b/.test(t.cls) && !/\bnw\b/.test(t.cls)),
        kind,
        last: txt(td[4]),
      };
    });
  }

  // จัดหน้าแบบหลายคอลัมน์ (ลิสต์เรียงอันดับ อ่านจากบนลงล่าง ซ้ายไปขวา) ให้ภาพไม่ยาว ส่งอีเมลง่าย
  function buildSheet(rows, meta) {
    const total = rows.reduce((s, r) => s + r.bytes, 0);
    const max = Math.max(1, ...rows.map((r) => r.bytes));
    const online = rows.filter((r) => r.online).length;
    const named = rows.filter((r) => !r.unknown).length;
    const top = rows[0];
    const over = rows.filter((r) => r.nw > 0);
    const cols = rows.length <= 16 ? 2 : rows.length <= 75 ? 3 : 4;
    const colW = 560;
    const width = cols * colW + (cols - 1) * 14 + 56;
    const per = Math.ceil(rows.length / cols);
    const C = { ink: '#1f2937', mute: '#6b7280', faint: '#9ca3af', line: '#eceef2', zebra: '#f9fafb', accent: '#2563eb', top: '#ea580c' };
    const dotColor = (cls) => /\bbad\b/.test(cls) ? '#dc2626' : /\bnw\b/.test(cls) ? '#f97316' : /\boff\b/.test(cls) ? '#7c3aed' : '#9ca3af';
    const kpi = (label, value, sub) => `<div style="flex:1;min-width:0;border:1px solid #e5e7eb;border-radius:12px;padding:10px 14px;background:#fff">
        <div style="font-size:12px;color:${C.mute}">${label}</div>
        <div style="font-size:21px;font-weight:700;color:${C.ink};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${value}</div>
        ${sub ? `<div style="font-size:11px;color:${C.faint};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${sub}</div>` : ''}</div>`;
    const row = (r, i) => {
      const pct = total ? r.bytes / total * 100 : 0;
      const w = Math.max(0.8, r.bytes / max * 100);
      const isTop = i < 3;
      const sub = [r.kind, r.id, r.ip].filter(Boolean).join(' · ') || (r.unknown ? 'ยังไม่ผูกชื่อ' : '');
      const nwPill = r.nw > 0 ? `<span style="flex:none;font-size:11px;font-weight:700;padding:1px 7px;border-radius:999px;background:#ffedd5;color:#c2410c;white-space:nowrap">ไม่เกี่ยวกับงาน ${fmtBytes(r.nw)}</span>` : '';
      // ป้ายสถานะเป็นตัวหนังสือสั้น ๆ แทนจุด (อ่านได้เลยว่าหมายถึงอะไร)
      const short = (t) => /\bbad\b/.test(t.cls) ? t.text.replace('⚠️', '').trim() : /\boff\b/.test(t.cls) ? t.text.replace('นอกเวลา', 'นอกเวลา') : t.text;
      const dots = r.tags.map((t) => `<span style="flex:none;font-size:10px;font-weight:600;padding:0 6px;border-radius:999px;white-space:nowrap;color:${dotColor(t.cls)};border:1px solid ${dotColor(t.cls)}55">${esc(short(t))}</span>`).join('');
      return `<div style="display:grid;grid-template-columns:28px 1fr 92px;align-items:center;gap:8px;padding:5px 12px;background:${i % 2 ? C.zebra : '#fff'};border-top:1px solid ${C.line}">
        <div style="font-size:12px;font-weight:700;color:${isTop ? C.top : C.faint};text-align:right">${i + 1}</div>
        <div style="min-width:0">
          <div style="display:flex;align-items:center;gap:6px;min-width:0">
            <span style="flex:0 1 auto;min-width:60px;font-size:13px;font-weight:600;color:${r.unknown ? C.mute : C.ink};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.title)}</span>${nwPill}${dots}
            <span style="flex:0 100 auto;min-width:0;font-size:11px;color:${C.faint};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-left:auto">${esc(sub)}</span>
          </div>
          <div style="height:5px;background:#eef2f7;border-radius:3px;margin-top:3px;overflow:hidden"><div style="height:100%;width:${w.toFixed(1)}%;background:${isTop ? C.top : C.accent}"></div></div>
        </div>
        <div style="text-align:right;line-height:1.15">
          <div style="font-size:13px;font-weight:700;color:${C.ink}">${fmtBytes(r.bytes)}</div>
          <div style="font-size:10px;color:${C.faint}">${pct >= 0.1 ? pct.toFixed(1) : '<0.1'}%</div>
        </div></div>`;
    };
    const lists = [];
    for (let c = 0; c < cols; c++) {
      const part = rows.slice(c * per, (c + 1) * per);
      if (!part.length) continue;
      lists.push(`<div style="width:${colW}px;background:#fff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;align-self:flex-start">
        <div style="display:flex;justify-content:space-between;padding:7px 12px;background:#f3f4f6;font-size:11px;font-weight:600;color:${C.mute}">
          <span>อันดับ ${c * per + 1}–${c * per + part.length}</span><span>ใช้งานวันนี้ · % ของทั้งหมด</span></div>
        ${part.map((r, k) => row(r, c * per + k)).join('')}</div>`);
    }
    return `<div style="font-family:inherit;color:${C.ink};background:#f3f4f6;padding:22px 28px;width:${width}px;box-sizing:border-box">
      <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:12px">
        <div><div style="font-size:22px;font-weight:700">ภาพรวมการใช้อินเทอร์เน็ตรายเครื่อง</div>
          <div style="font-size:13px;color:${C.mute};margin-top:2px">${esc(meta.dateText)}${meta.extra ? ` · ${esc(meta.extra)}` : ''}</div></div>
        <div style="font-size:11px;color:${C.mute};text-align:right">RSM Network · ข้อมูลจาก FortiGate<br>บันทึกภาพ ${esc(meta.made)} น.</div>
      </div>
      <div style="display:flex;gap:10px;margin-bottom:12px">
        ${kpi('จำนวนเครื่อง', `${rows.length} เครื่อง`, `ระบุชื่อแล้ว ${named} · ยังไม่ระบุ ${rows.length - named}`)}
        ${kpi('ใช้รวมทั้งหมด', fmtBytes(total), `เฉลี่ย ${fmtBytes(rows.length ? total / rows.length : 0)} ต่อเครื่อง`)}
        ${kpi('ใช้มากที่สุด', top ? esc(top.title) : '—', top ? `${fmtBytes(top.bytes)} · ${total ? (top.bytes / total * 100).toFixed(1) : 0}% ของทั้งหมด` : '')}
        ${kpi('ใช้แอปไม่เกี่ยวกับงาน', `${over.length} เครื่อง`, over.length ? `รวม ${fmtBytes(over.reduce((s2, r) => s2 + r.nw, 0))} · มากสุด ${esc(over.slice().sort((a2, b2) => b2.nw - a2.nw)[0].title)}` : 'ไม่มีเครื่องที่เกินเกณฑ์')}
        ${kpi('ออนไลน์ตอนนี้', `${online} เครื่อง`, '')}
      </div>
      <div style="display:flex;gap:14px;align-items:flex-start">${lists.join('')}</div>
      <div style="font-size:11px;color:${C.mute};margin-top:10px">
        เรียงจากใช้มากไปน้อย (อ่านจากบนลงล่าง ซ้ายไปขวา) · แถบสีส้ม = 3 อันดับแรก · <span style="color:#c2410c;font-weight:700">ไม่เกี่ยวกับงาน X MB</span> = ใช้แอปไม่เกี่ยวกับงาน (Facebook, TikTok ฯลฯ) รวมเกิน 10 MB หรือแอปเดียวเกิน 5 MB · <span style="color:#7c3aed;font-weight:600">นอกเวลา X</span> = ใช้เน็ตนอกเวลางาน · <span style="color:#dc2626;font-weight:600">บล็อก N</span> = จำนวนครั้งที่ FortiGate บล็อกเว็บ (Web Filter) · <span style="color:#dc2626;font-weight:600">บล็อก MAC</span> = เครื่องที่บล็อก MAC ใน FortiGate แล้ว (ต่อท้าย "ยังใช้เน็ต" ถ้า IP เดิมยังไม่หมดอายุ) · <span style="color:#dc2626;font-weight:600">ผิดปกติ</span> = เชื่อมต่อถี่ผิดปกติ ควรตรวจเครื่อง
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

      const scale = sheet.scrollHeight > 3000 ? 1.5 : 2; // กันภาพใหญ่เกินขีดจำกัดของ canvas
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
