/* RSM Network — ปรับหน้าเว็บเล็กน้อยโดยไม่แก้ app.js (โหลดก่อน app.js)
   - ซ่อนปุ่มช่วงเวลา "16:00 เมื่อวาน – 16:00 วันนี้" และ "นอกเวลางานเมื่อคืน"
   - ค่าเริ่มต้นของแท็บรายงานเป็น "วันนี้" */
(() => {
  'use strict';
  const HIDE_PRESETS = ['daily', 'night'];
  try {
    const saved = JSON.parse(localStorage.getItem('rsm-range') || 'null');
    if (!saved || (saved.preset && HIDE_PRESETS.includes(saved.preset))) localStorage.setItem('rsm-range', JSON.stringify({ preset: 'today' }));
  } catch (e) { /* ไม่มี storage */ }
  try {
    const st = document.createElement('style');
    st.textContent = HIDE_PRESETS.map((k) => `#rPresets [data-preset="${k}"]`).join(',') + '{display:none!important}';
    (document.head || document.documentElement).appendChild(st);
  } catch (e) { /* ไม่กระทบการทำงานของหน้า */ }
})();
