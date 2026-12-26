/* theme-soft.js — ส่วนเสริมของธีม Soft Bento (ไฟล์เสริม Project Infar)
   วาดวงกลมสัดส่วน "คนที่ใช้แอปไม่เกี่ยวกับงาน / เครื่องทั้งหมด" ในการ์ดนอกเวลางาน/ไม่เกี่ยวกับงาน
   ใช้ตัวเลขเดียวกับปุ่มตัวกรองในตาราง (คำนวณโดย app.js) จึงตรงกับเกณฑ์ 10 MB / แอปเดียว 5 MB เสมอ */
(() => {
  'use strict';
  const num = (el) => Number(String(el ? el.textContent : '').replace(/[^\d]/g, '')) || 0;

  function draw() {
    const card = document.getElementById('kOff') && document.getElementById('kOff').closest('.card');
    if (!card) return;
    const nwChip = document.querySelector('#chips [data-filter="nonwork"] .n');
    const allChip = document.querySelector('#chips [data-filter="all"] .n');
    let box = card.querySelector('.nw-donut');
    if (!nwChip || !allChip) { if (box) box.remove(); return; }
    const nw = num(nwChip);
    const all = num(allChip);
    const pct = all ? Math.min(100, (nw / all) * 100) : 0;
    if (!box) {
      box = document.createElement('div');
      box.className = 'nw-donut';
      box.innerHTML = '<div class="ring" role="img"><b></b></div><span></span>';
      card.appendChild(box);
    }
    const ring = box.querySelector('.ring');
    ring.style.background = `conic-gradient(#E8590C 0 ${pct.toFixed(1)}%, rgba(255,255,255,.8) 0)`;
    ring.setAttribute('aria-label', `ใช้แอปไม่เกี่ยวกับงาน ${nw} จาก ${all} เครื่อง`);
    box.querySelector('b').textContent = String(nw);
    box.querySelector('span').textContent = `จาก ${all} เครื่อง ใช้แอปไม่เกี่ยวกับงาน (${pct.toFixed(0)}%)`;
  }

  // app.js สร้างปุ่มตัวกรองใหม่ทุกครั้งที่ข้อมูลเปลี่ยน → วาดตามหลังจากนั้น
  window.addEventListener('rsm:snap', () => setTimeout(draw, 60));
  const watch = () => {
    const chips = document.getElementById('chips');
    if (!chips) return;
    new MutationObserver(() => draw()).observe(chips, { childList: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
})();
