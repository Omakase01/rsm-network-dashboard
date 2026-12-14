/* RSM Network — ปุ่ม "ดาวน์โหลดเป็นรูปภาพ (ทุกเครื่อง)" ในการ์ด "พนักงานและอุปกรณ์" (ไฟล์เสริม ไม่แก้ app.js)
   - กางตารางให้แสดงครบทุกเครื่อง (ตามตัวกรอง / การค้นหา / การเรียงที่เลือกอยู่) แล้วถ่ายเป็นภาพ PNG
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

  async function exportImage(btn) {
    const label = btn.textContent;
    btn.disabled = true; btn.textContent = 'กำลังสร้างภาพ…';
    let holder = null;
    try {
      const html2canvas = await loadH2C();
      expandAll();
      const card = btn.closest('.card');
      const table = card && card.querySelector('table');
      if (!table || !$('devRows').querySelector('tr[data-key]')) throw new Error('ยังไม่มีข้อมูลเครื่องให้บันทึก');

      const cs = getComputedStyle(card);
      const bodyBg = getComputedStyle(document.body).backgroundColor;
      const bg = cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' ? cs.backgroundColor : bodyBg;
      const date = ($('dateInput') && $('dateInput').value) || bkkDate();
      const now = new Date(Date.now() + 7 * 3600e3);
      const made = `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}`;
      const filterBtn = card.querySelector('#chips [aria-pressed="true"], #chips .on, #chips .active');
      const search = ($('searchInput') && $('searchInput').value.trim()) || '';
      const sortSel = $('sortSelect');
      const sortText = sortSel ? sortSel.options[sortSel.selectedIndex].text : '';
      const extra = [filterBtn ? `ตัวกรอง: ${[...filterBtn.childNodes].map((x) => x.textContent.trim()).filter(Boolean).join(' ')}` : '', search ? `ค้นหา: "${search}"` : '', sortText].filter(Boolean).join(' · ');

      // สร้างสำเนาไว้นอกจอ แสดงตารางเต็มความสูง (ไม่มี scroll)
      holder = document.createElement('div');
      holder.className = 'card s4';
      holder.style.cssText = `position:fixed;left:-20000px;top:0;width:1180px;padding:28px 32px;background:${bg};border-radius:20px;box-sizing:border-box;`;
      holder.innerHTML = `<div class="card-head" style="display:flex;justify-content:space-between;align-items:flex-end;gap:16px;margin-bottom:6px">
          <div><h2 style="margin:0">พนักงานและอุปกรณ์ — การใช้อินเทอร์เน็ต</h2>
          <div class="small muted" style="margin-top:4px">${thaiDateLong(date)} · ${($('devCount') && $('devCount').textContent) || ''}${extra ? ` · ${extra}` : ''}</div></div>
          <div class="small muted" style="text-align:right">RSM Network · ข้อมูลจาก FortiGate<br>บันทึกภาพ ${made} น.</div></div>`;
      const wrap = document.createElement('div');
      wrap.className = 'table-wrap';
      wrap.style.cssText = 'overflow:visible;max-height:none;margin:0;padding:0';
      const clone = table.cloneNode(true);
      clone.querySelectorAll('[data-more]').forEach((b) => b.closest('tr') && b.closest('tr').remove());
      clone.querySelectorAll('th').forEach((th) => { th.style.position = 'static'; });
      clone.style.width = '100%';
      wrap.appendChild(clone);
      holder.appendChild(wrap);
      document.body.appendChild(holder);
      if (document.fonts && document.fonts.ready) await document.fonts.ready;

      const scale = holder.scrollHeight > 6000 ? 1.5 : 2; // กันภาพใหญ่เกินขีดจำกัดของ canvas
      const canvas = await html2canvas(holder, { backgroundColor: bg, scale, useCORS: true, logging: false,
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
    btn.textContent = 'ดาวน์โหลดเป็นรูปภาพ (ทุกเครื่อง)';
    btn.title = 'บันทึกตาราง "พนักงานและอุปกรณ์" ทุกเครื่องเป็นไฟล์ภาพ PNG (ตามตัวกรอง / การค้นหา / การเรียงที่เลือกอยู่)';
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
