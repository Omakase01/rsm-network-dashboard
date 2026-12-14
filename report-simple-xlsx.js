/* RSM Network — Excel ของ "รายงานแบบง่าย" (ไฟล์แยก โหลดโดย report-export.js)
   แก้หน้าตา Excel ได้ที่ไฟล์นี้ไฟล์เดียว โดยไม่ต้องแตะ report-export.js */
window.RSMSimpleXlsx = function (D, doc, R) {
  'use strict';
  const { XL, n, MB, bytes, fmtN, windowText, nowText, offMin, nwMin, coverageNote, insights, spanText, thaiDate, hourBuckets, save, fileTag } = R;

    // สไตล์: 7 หัวเรื่อง, 8 ตัวเทา, 9 ป้าย KPI, 10 ค่า KPI, 11 ข้อความมีกรอบ, 12 MB มีกรอบ, 13 จำนวนมีกรอบ,
    // 14/15/16 สถานะ ควรตรวจสอบ/ปกติ/IT, 17 หัวตาราง, 18 เปอร์เซ็นต์, 19 หัวข้อย่อย, 20 หมายเหตุ, 21 ตัวหนามีกรอบ
    const r = D.r; const S = (v, s) => ({ v, s });
    const mbv = (b) => Math.round(n(b) / MB * 10) / 10;
    const stS = (x) => (x.ex ? 16 : x.flag ? 14 : 15);
    const stT = (x) => (x.ex ? ((x.role && x.role.group) || 'ยกเว้น') : x.flag ? 'ควรตรวจสอบ' : 'ปกติ');
    const peak = (p) => { const m = new Map(); (p.hourly || []).forEach((h) => { const k = String(h.t).slice(11, 13); m.set(k, (m.get(k) || 0) + n(h.bytes)); }); let best = ''; let bv = 0; m.forEach((v, k) => { if (v > bv) { bv = v; best = k; } }); return best ? `${best}:00–${String(+best + 1).padStart(2, '0')}:00` : ''; };
    const svcTop = D.services.filter((s) => s.bytes >= nwMin(r)).slice(0, 10);
    const svcTot = D.services.reduce((a, s) => a + s.bytes, 0);
    const exNote = D.exPeople.length ? ' (ไม่นับฝ่าย IT)' : '';

    // ---------- แผ่น 1: สรุป (8 คอลัมน์เท่ากัน จัดเป็นบล็อก)
    // 22 ป้ายหัวข้อ (เทา ตัวหนา) · 23 ข้อความมีกรอบ เยื้อง · 24/25/26 ตัวเลขใหญ่ ส้ม/เขียว/ฟ้า · 27 หมายเหตุเทา · 28 ชื่อบริการตัวหนา
    const E = (s) => S('', s);
    const lines = (txt, perLine) => Math.max(1, Math.ceil(String(txt).length / perLine));
    const s1 = []; const m1 = []; const h1 = {}; const cf1 = [];
    const push = (row, ht, merges) => { s1.push(row); const r = s1.length; if (ht) h1[r] = ht; (merges || []).forEach((m) => m1.push(m.replace(/#/g, r))); return r; };
    const gap = () => push([], 8);
    push([S('RSM Network · รายงานสำหรับผู้บริหารและหัวหน้างาน', 8)], 18, ['A#:H#']);
    push([S('รายงานการใช้อินเทอร์เน็ต', 7)], 38, ['A#:H#']);
    push([S(`ช่วงเวลา ${windowText(r)}   ·   เวลางาน ${D.cfg.text}${D.sel.filtered ? `   ·   เฉพาะ: ${D.sel.label}` : ''}   ·   จัดทำ ${nowText()}`, 8)], 20, ['A#:H#']);
    gap();
    push([S('เครื่องที่ใช้งาน', 9), E(9), S('ปริมาณใช้งานรวม', 9), E(9), S('ใช้นอกเวลางาน', 9), E(9), S('ใช้งานไม่เกี่ยวกับงาน', 9), E(9)], 24, ['A#:B#', 'C#:D#', 'E#:F#', 'G#:H#']);
    push([S(`${fmtN.format(D.sel.people.length)} เครื่อง`, 10), E(10), S(bytes(D.total), 10), E(10), S(`${fmtN.format(D.offPeople.length)} เครื่อง`, D.offPeople.length ? 24 : 10), E(D.offPeople.length ? 24 : 10), S(`${fmtN.format(D.nwPeople.length)} เครื่อง`, D.nwPeople.length ? 24 : 10), E(D.nwPeople.length ? 24 : 10)], 40, ['A#:B#', 'C#:D#', 'E#:F#', 'G#:H#']);
    push([S(`รู้ชื่อผู้ใช้ ${fmtN.format(D.named.length)} · ไม่ระบุ ${fmtN.format(D.unnamed.length)}`, 9), E(9), S(`ช่วง ${fmtN.format(n(r.hours))} ชั่วโมง`, 9), E(9), S(`เกิน ${bytes(offMin(r))}${exNote}`, 9), E(9), S(`เกิน ${bytes(nwMin(r))}${exNote}`, 9), E(9)], 22, ['A#:B#', 'C#:D#', 'E#:F#', 'G#:H#']);
    gap(); gap();
    push([S('สรุปสั้น ๆ', 19)], 26, ['A#:H#']);
    insights(D).forEach((txt, i) => push([S(['นอกเวลางาน', 'ไม่เกี่ยวกับงาน', 'Web Filter'][i] || '', 22), E(22), S(txt, 23), E(23), E(23), E(23), E(23), E(23)], Math.max(30, lines(txt, 78) * 18 + 12), ['A#:B#', 'C#:H#']));
    gap(); gap();
    push([S('บริการที่ไม่เกี่ยวกับงานที่ใช้มากที่สุด', 19)], 26, ['A#:H#']);
    push([S('บริการ', 17), E(17), E(17), S('ปริมาณ', 17), S('จำนวนเครื่อง', 17), S('สัดส่วนจากการใช้งานที่ไม่เกี่ยวกับงานทั้งหมด', 17), E(17), E(17)], 30, ['A#:C#', 'F#:H#']);
    if (svcTop.length) {
      const first = s1.length + 1;
      svcTop.forEach((sv) => push([S(sv.name, 28), E(28), E(28), S(mbv(sv.bytes), 12), S(sv.users, 13), S(svcTot ? sv.bytes / svcTot : 0, 18), E(18), E(18)], 24, ['A#:C#', 'F#:H#']));
      cf1.push(`<conditionalFormatting sqref="F${first}:F${s1.length}"><cfRule type="dataBar" priority="1"><dataBar><cfvo type="num" val="0"/><cfvo type="num" val="1"/><color rgb="FFFF9F0A"/></dataBar></cfRule></conditionalFormatting>`);
    } else push([S('ไม่พบการใช้งานที่ไม่เกี่ยวกับงาน', 23), E(23), E(23), E(23), E(23), E(23), E(23), E(23)], 26, ['A#:H#']);
    gap(); gap();
    push([S('สถานะรายบุคคล', 19)], 26, ['A#:H#']);
    push([S('ควรตรวจสอบ', 14), E(14), S('ปกติ', 15), E(15), S('ฝ่าย IT / ยกเว้น', 16), E(16), S('ไม่ระบุเจ้าของ', 9), E(9)], 24, ['A#:B#', 'C#:D#', 'E#:F#', 'G#:H#']);
    push([S(`${fmtN.format(D.named.filter((x) => x.flag).length)} คน`, 24), E(24), S(`${fmtN.format(D.named.filter((x) => !x.flag && !x.ex).length)} คน`, 25), E(25), S(`${fmtN.format(D.named.filter((x) => x.ex).length)} คน`, 26), E(26), S(`${fmtN.format(D.unnamed.length)} เครื่อง`, 10), E(10)], 38, ['A#:B#', 'C#:D#', 'E#:F#', 'G#:H#']);
    gap(); gap();
    const note = [`ข้อมูลจาก Firewall ของบริษัท (FortiGate) นับเฉพาะการใช้อินเทอร์เน็ตผ่านเครือข่ายบริษัท`,
      `"นอกเวลางาน" คือนอกช่วง ${D.cfg.text}  ·  "ไม่เกี่ยวกับงาน" เช่น โซเชียลมีเดีย วิดีโอ ช้อปปิ้ง เกม`,
      'ชื่อบริการประมาณจากเจ้าของปลายทาง (IP) จึงเป็นค่าโดยประมาณ  ·  การถูก Web Filter บล็อกบางส่วนเป็นแอปหรือโฆษณาที่เชื่อมต่อเองอัตโนมัติ',
      'ปริมาณ TikTok / YouTube / Facebook มักต่ำกว่าความจริง เพราะวิดีโอส่วนใหญ่ส่งจากเซิร์ฟเวอร์ cache ของผู้ให้บริการเน็ตในไทย (YouTube บางส่วนถูกนับเป็น Google)  ·  ใช้ดูว่าใครเข้าแอปอะไร ช่วงไหน — ไม่ควรใช้ปริมาณ MB จัดอันดับหรือตัดสินโดยตรง',
      ...(D.exPeople.length ? [`ไม่นับเป็นประเด็น: ${D.exPeople.map((x) => `${x.w.title} (${(x.role && x.role.group) || 'ยกเว้น'})`).join(', ')} — ยังแสดงปริมาณใช้งานตามจริง`] : []),
      ...(coverageNote(r) ? [coverageNote(r)] : [])];
    push([S('หมายเหตุ', 27), E(27), S(note.map((x) => `•  ${x}`).join('\n'), 27), E(27), E(27), E(27), E(27), E(27)], note.reduce((a, x) => a + lines(x, 110), 0) * 14 + 8, ['A#:B#', 'C#:H#']);

    // ---------- แผ่น 2: รายบุคคล
    const head = ['#', 'ชื่อ', 'รหัสพนักงาน', 'สถานะ', 'ใช้งานรวม', 'ไม่เกี่ยวกับงาน', '% ไม่เกี่ยวกับงาน', 'บริการที่ไม่เกี่ยวกับงาน (มากสุด 3 อันดับ)', 'นอกเวลางาน', 'ช่วงนอกเวลางาน', 'ชั่วโมงที่ใช้มากที่สุด', 'หมายเหตุ'];
    const people = D.named.map((x, i) => {
      const p = x.p; const nw = n(p.nonwork_bytes);
      return [S(i + 1, 13), S(x.w.name, 21), S(x.w.id || '', 11), S(stT(x), stS(x)), S(mbv(p.bytes), 12), S(mbv(nw), 12), S(n(p.bytes) ? nw / n(p.bytes) : 0, 18),
        S((p.nonwork_providers || []).slice(0, 3).map((e) => `${e.name} ${bytes(e.bytes)}`).join(', ') || '—', 11),
        S(mbv(p.off_hours_bytes), 12), S(x.off ? spanText(p.off_hours_first, p.off_hours_last) : '—', 11), S(peak(p) || '—', 11),
        S(x.ex ? `${(x.role && x.role.group) || 'ยกเว้น'} — ${(x.role && x.role.note) || 'ใช้งานมากตามหน้าที่'}` : (x.flag ? 'ใช้งานเกินเกณฑ์ ควรพูดคุย/ตรวจสอบ' : 'ใช้งานในเวลางานตามปกติ'), 11)];
    });
    const s2 = [[S(`รายบุคคล (${fmtN.format(D.named.length)} คน) — เรียงคนที่ควรตรวจสอบไว้ก่อน`, 19)], [S(`${windowText(r)} · หน่วย MB · กดลูกศรที่หัวตารางเพื่อกรอง/เรียง`, 8)], head.map((h) => S(h, 17)), ...people];
    const last2 = s2.length;
    const cf2 = last2 > 3 ? [`<conditionalFormatting sqref="E4:E${last2}"><cfRule type="dataBar" priority="1"><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="FF5B9BD5"/></dataBar></cfRule></conditionalFormatting>`,
      `<conditionalFormatting sqref="F4:F${last2}"><cfRule type="dataBar" priority="2"><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="FFFF9F0A"/></dataBar></cfRule></conditionalFormatting>`] : [];

    // ---------- แผ่น 3: เวลาไหนทำงาน / เวลาไหนเข้าแอปไม่เกี่ยวกับงาน (รายชั่วโมง + จำนวนนาที) — ผู้ใช้ขอ 2026-12-14
    // ใช้ people[].nonwork_minutes จาก API: [ 'YYYY-MM-DD HH:00', บริการ, นาที, 'HH:MM' แรก, 'HH:MM' สุดท้าย, bytes ]
    // นาที = นาทีที่มีข้อมูลของบริการนั้นจริง (Agent v3.4+) ความละเอียดประมาณ ±1–2 นาที
    const B2 = hourBuckets(r);
    const keys = B2.keys;
    const lab = (k) => (B2.daily ? thaiDate(k, false) : `${k.slice(11, 13)}:00`);
    const bucketOf = (t) => (B2.daily ? String(t).slice(0, 10) : String(t).slice(0, 13));
    const workCfg = D.cfg;
    const isWorkKey = (k) => {
      if (B2.daily) return true;
      const h = Number(k.slice(11, 13)); const [y, mo, d] = k.slice(0, 10).split('-').map(Number);
      const wd = (new Date(Date.UTC(y, mo - 1, d)).getUTCDay() + 6) % 7;
      const wh = (r.workHours || {});
      return (wh.days || [0, 1, 2, 3, 4, 5]).includes(wd) && h >= parseInt(wh.start || '08', 10) && h < parseInt(wh.end || '17', 10);
    };
    const shortName = (n) => String(n).replace(/^Meta \(Facebook \/ Instagram \/ WhatsApp\)$/, 'Meta (FB/IG/WA)');
    const minRows = [];
    [...D.named, ...D.unnamed].forEach((x) => {
      const p = x.p; const nm = Array.isArray(p.nonwork_minutes) ? p.nonwork_minutes : null;
      const used = new Map(); (p.hourly || []).forEach((h) => { if (n(h.bytes)) used.set(bucketOf(h.t), (used.get(bucketOf(h.t)) || 0) + n(h.bytes)); });
      const perKey = new Map(); const perApp = new Map();
      (nm || []).forEach(([t, name, mins, first, last]) => {
        const k = bucketOf(t); const m = n(mins); if (!m) return;
        perKey.set(k, (perKey.get(k) || 0) + m);
        const a = perApp.get(name) || { mins: 0, spans: [] };
        a.mins += m; a.spans.push(B2.daily ? `${thaiDate(String(t).slice(0, 10), false)} ${first}–${last}` : `${first}–${last}`);
        perApp.set(name, a);
      });
      const total = [...perKey.values()].reduce((s2, v) => s2 + v, 0);
      const legacy = !nm || (!nm.length && n(p.nonwork_bytes) > 0);
      if (!x.w.name && !total) return; // เครื่องไม่ระบุเจ้าของ แสดงเฉพาะที่มีการใช้แอปไม่เกี่ยวกับงาน
      const cells = keys.map((k) => {
        const m = perKey.get(k);
        if (m) return S(`ไม่เกี่ยวกับงาน ${m} น.`, 14);
        if (!used.get(k)) return S('', 11);
        if (legacy) return S('ใช้งาน', 11);
        return isWorkKey(k) ? S('ทำงาน', 15) : S('ใช้นอกเวลา', 11);
      });
      const apps = [...perApp.entries()].sort((a2, b2) => b2[1].mins - a2[1].mins);
      const remark = legacy ? 'ช่วงนี้ยังไม่มีรายละเอียดนาที (ข้อมูลก่อนอัปเดต Agent v3.4)'
        : apps.length ? apps.map(([name, a2]) => `${shortName(name)} ${a2.mins} นาที (${a2.spans.join(', ')})`).join(' · ') : 'ทำงานปกติ ไม่พบการใช้แอปไม่เกี่ยวกับงาน';
      minRows.push({ total, row: [S(x.w.name || x.w.title, 21), S(stT(x), stS(x)), ...cells, S(total, 13), S(remark, 11)], lines: Math.max(1, Math.ceil(remark.length / 70)) });
    });
    minRows.sort((a2, b2) => b2.total - a2.total);
    const s3 = [[S(`เวลาไหนทำงาน / เวลาไหนเข้าแอปไม่เกี่ยวกับงาน (${B2.daily ? 'รายวัน' : 'รายชั่วโมง'})`, 19)],
      [S(`${windowText(r)} · ช่อง "ไม่เกี่ยวกับงาน X น." = จำนวนนาทีที่ใช้ (ความละเอียดประมาณ ±1–2 นาที) · เปิดสั้น ๆ / แอปที่ทำงานเบื้องหลังไม่นับ · เวลางาน ${workCfg.text} · ปริมาณ TikTok/YouTube/Facebook อาจต่ำกว่าจริง`, 8)],
      [S('ชื่อ / เครื่อง', 17), S('สถานะ', 17), ...keys.map((k) => S(lab(k), 17)), S('รวม (นาที)', 17), S('หมายเหตุ: ใช้อะไร กี่นาที ช่วงไหน', 17)],
      ...minRows.map((e) => e.row)];
    const lastCol3 = col3(keys.length + 3); const last3 = s3.length;
    function col3(i) { let c = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) c = String.fromCharCode(65 + ((i - 1) % 26)) + c; return c; }
    const m3 = [`A1:${lastCol3}1`, `A2:${lastCol3}2`];
    const h3 = { 1: 28, 2: 30, 3: 30 }; minRows.forEach((e, i) => { h3[i + 4] = Math.max(22, e.lines * 16 + 6); });
    const totCol = col3(keys.length + 2);
    const cf3 = minRows.length ? [`<conditionalFormatting sqref="${totCol}4:${totCol}${last3}"><cfRule type="dataBar" priority="1"><dataBar><cfvo type="num" val="0"/><cfvo type="max"/><color rgb="FFFF9F0A"/></dataBar></cfRule></conditionalFormatting>`] : [];

    // ---------- แผ่น 4: เครื่องไม่ระบุเจ้าของ
    const unk = D.unnamed.slice().sort((a, b) => n(b.p.bytes) - n(a.p.bytes));
    const s4 = [[S(`เครื่องที่ยังไม่ระบุเจ้าของ (${fmtN.format(unk.length)} เครื่อง)`, 19)], [S('ส่วนใหญ่เป็นมือถือหรืออุปกรณ์ที่ยังไม่ได้ลงทะเบียน MAC ในรายชื่อพนักงาน', 8)],
      ['เครื่อง', 'สถานะ', 'ใช้งานรวม', 'ไม่เกี่ยวกับงาน', 'นอกเวลางาน', 'บริการที่ไม่เกี่ยวกับงาน'].map((h) => S(h, 17)),
      ...unk.map((x) => [S(x.w.title, 11), S(stT(x), stS(x)), S(mbv(x.p.bytes), 12), S(mbv(x.p.nonwork_bytes), 12), S(mbv(x.p.off_hours_bytes), 12), S((x.p.nonwork_providers || []).slice(0, 3).map((e) => `${e.name} ${bytes(e.bytes)}`).join(', ') || '—', 11)])];

    const sheets = [
      { name: 'สรุป', noGrid: true, fit: 'page', portrait: true, cf: cf1, widths: [15, 15, 15, 15, 15, 15, 15, 15], rows: s1, merges: m1, heights: h1 },
      { name: 'รายบุคคล', noGrid: true, fit: true, freeze: 3, filter: true, headerRow: 3, widths: [6, 30, 13, 15, 14, 15, 12, 46, 13, 30, 16, 40], rows: s2, merges: ['A1:L1', 'A2:L2'], heights: { 1: 28, 3: 32 }, cf: cf2 },
      { name: B2.daily ? 'ทำงาน-ไม่เกี่ยวกับงาน รายวัน' : 'ทำงาน-ไม่เกี่ยวกับงาน รายชม.', noGrid: true, fit: true, freeze: 3, widths: [30, 14, ...keys.map(() => (B2.daily ? 20 : 19)), 11, 70], rows: s3, merges: m3, heights: h3, cf: cf3 },
    ];
    if (unk.length) sheets.push({ name: 'ไม่ระบุเจ้าของ', noGrid: true, fit: true, freeze: 3, filter: true, headerRow: 3, widths: [40, 15, 13, 15, 13, 50], rows: s4, merges: ['A1:F1', 'A2:F2'], heights: { 1: 28, 3: 30 } });
    save(XL.book(sheets), `internet-report-simple_${fileTag(r)}.xlsx`, doc);
  };
