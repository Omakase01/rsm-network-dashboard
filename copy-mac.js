/* copy-mac.js — ปุ่มคัดลอก MAC Address (ไฟล์เสริม Project Infar)
   ปุ่ม <button class="copy-mac" data-copy-mac="xx:xx:..."> อยู่ในตารางพนักงานและอุปกรณ์ และการ์ดเครื่องที่บล็อก MAC
   กดแล้วคัดลอก MAC (รูปแบบ aa:bb:cc:dd:ee:ff ใช้วางใน FortiGate ได้เลย) โดยไม่เปิดหน้ารายละเอียดของแถว
   ปุ่มไม่มีตัวหนังสือข้างใน (ไอคอนมาจาก CSS) เพื่อไม่ให้ปนกับข้อความที่ภาพรวม PNG อ่านจากตาราง */
(() => {
  'use strict';
  const css = document.createElement('style');
  css.textContent = `
.copy-mac{display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;margin-left:6px;width:22px;height:20px;padding:0;border-radius:6px;border:1px solid rgba(148,163,184,.35);background:rgba(148,163,184,.12);color:inherit;cursor:pointer;opacity:.75;transition:opacity .15s,background .15s}
.copy-mac:hover{opacity:1;background:rgba(148,163,184,.28)}
.copy-mac::before{content:"⧉";font-size:12px;line-height:1}
.copy-mac.done{opacity:1;border-color:rgba(34,197,94,.6);background:rgba(34,197,94,.18)}
.copy-mac.done::before{content:"✓";color:#22c55e}
.copy-mac-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;padding:8px 14px;border-radius:10px;background:#111827;color:#f9fafb;font-size:13px;box-shadow:0 6px 20px rgba(0,0,0,.35);pointer-events:none;opacity:0;transition:opacity .2s}
.copy-mac-toast.show{opacity:1}`;
  document.head.appendChild(css);

  async function copyText(t) {
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(t); return true; } } catch (e) { /* ใช้วิธีสำรอง */ }
    const ta = document.createElement('textarea');
    ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove(); return ok;
  }

  let toast = null; let toastTimer = 0;
  function showToast(msg) {
    if (!toast) { toast = document.createElement('div'); toast.className = 'copy-mac-toast'; document.body.appendChild(toast); }
    toast.textContent = msg; toast.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
  }

  // capture phase: จับก่อนที่แถวตารางจะเปิดหน้ารายละเอียด
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest && e.target.closest('[data-copy-mac]');
    if (!btn) return;
    e.preventDefault(); e.stopPropagation();
    const mac = String(btn.dataset.copyMac || '').trim().toLowerCase();
    if (!mac) return;
    const ok = await copyText(mac);
    if (ok) {
      btn.classList.add('done');
      setTimeout(() => btn.classList.remove('done'), 1500);
      showToast(`คัดลอก MAC ${mac} แล้ว`);
    } else {
      showToast('คัดลอกไม่ได้ — เลือกข้อความแล้วกด Ctrl+C แทน');
    }
  }, true);
})();
