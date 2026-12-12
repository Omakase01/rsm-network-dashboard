/* RSM Network — Excel ของ "รายงานแบบง่าย" (ไฟล์แยก โหลดโดย report-export.js)
   แก้หน้าตา Excel ได้ที่ไฟล์นี้ไฟล์เดียว โดยไม่ต้องแตะ report-export.js */
window.RSMSimpleXlsx = function (D, doc, R) {
  'use strict';
  const { XL, n, MB, bytes, fmtN, windowText, nowText, offMin, nwMin, coverageNote, insights, spanText, thaiDate, save, fileTag } = R;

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

    // ---------- แผ่น 3: ช่วงที่ใช้งานไม่เกี่ยวกับงาน (แทน heatmap รายชั่วโมง — ผู้ใช้ขอ 2026-12-12)
    // 1 แถว = 1 คน × 1 บริการที่ไม่เกี่ยวกับงาน · ช่วงเวลา = ครั้งแรก–ครั้งสุดท้ายที่พบในช่วงรายงาน (ระดับชั่วโมง โดยประมาณ)
    const NW_MIN_ROW = 0.5 * MB; // ตัดรายการเล็กกว่า 0.5 MB ออก (ส่วนใหญ่เป็นการเชื่อมต่ออัตโนมัติของแอป)
    const nwRows = [];
    [...D.named, ...D.unnamed].forEach((x) => {
      const list = (x.p.nonwork_providers || []).filter((e) => n(e.bytes) >= NW_MIN_ROW).sort((a, b) => n(b.bytes) - n(a.bytes));
      if (!list.length) return;
      list.forEach((e, i) => {
        const off = n(e.off_hours_bytes); const tot = n(e.bytes);
        nwRows.push([S(x.w.name || x.w.title, 21), S(x.w.id || '', 11), S(stT(x), stS(x)),
          S(e.name, 28), S(e.category || '', 11), S(spanText(e.first_seen, e.last_seen) || '—', 11),
          S(mbv(tot), 12), S(mbv(tot - off), 12), S(mbv(off), 12)]);
      });
    });
    const s3 = [[S('ช่วงเวลาที่ใช้งานไม่เกี่ยวกับงาน — ใคร ใช้อะไร ช่วงไหน', 19)],
      [S(`${windowText(r)} · ช่วงเวลา = ครั้งแรกถึงครั้งสุดท้ายที่พบในช่วงรายงาน (ระดับชั่วโมง โดยประมาณ) · นอกเวลางาน = นอก ${D.cfg.text} · หน่วย MB · ไม่แสดงรายการต่ำกว่า 0.5 MB · ปริมาณ TikTok/YouTube/Facebook มักต่ำกว่าจริง (ส่วนหนึ่งมาจาก cache ของผู้ให้บริการเน็ตในไทย)`, 8)],
      ['ชื่อ / เครื่อง', 'รหัสพนักงาน', 'สถานะ', 'บริการ', 'ประเภท', 'ช่วงเวลาที่ใช้', 'ปริมาณ', 'ในเวลางาน', 'นอกเวลางาน'].map((h) => S(h, 17)),
      ...(nwRows.length ? nwRows : [[S('ไม่พบการใช้งานที่ไม่เกี่ยวกับงานในช่วงนี้', 11)]])];
    const last3 = s3.length;
    const m3 = ['A1:I1', 'A2:I2'];
    const cf3 = nwRows.length ? [`<conditionalFormatting sqref="G4:G${last3}"><cfRule type="dataBar" priority="1"><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="FFFF9F0A"/></dataBar></cfRule></conditionalFormatting>`] : [];

    // ---------- แผ่น 4: เครื่องไม่ระบุเจ้าของ
    const unk = D.unnamed.slice().sort((a, b) => n(b.p.bytes) - n(a.p.bytes));
    const s4 = [[S(`เครื่องที่ยังไม่ระบุเจ้าของ (${fmtN.format(unk.length)} เครื่อง)`, 19)], [S('ส่วนใหญ่เป็นมือถือหรืออุปกรณ์ที่ยังไม่ได้ลงทะเบียน MAC ในรายชื่อพนักงาน', 8)],
      ['เครื่อง', 'สถานะ', 'ใช้งานรวม', 'ไม่เกี่ยวกับงาน', 'นอกเวลางาน', 'บริการที่ไม่เกี่ยวกับงาน'].map((h) => S(h, 17)),
      ...unk.map((x) => [S(x.w.title, 11), S(stT(x), stS(x)), S(mbv(x.p.bytes), 12), S(mbv(x.p.nonwork_bytes), 12), S(mbv(x.p.off_hours_bytes), 12), S((x.p.nonwork_providers || []).slice(0, 3).map((e) => `${e.name} ${bytes(e.bytes)}`).join(', ') || '—', 11)])];

    const sheets = [
      { name: 'สรุป', noGrid: true, fit: 'page', portrait: true, cf: cf1, widths: [15, 15, 15, 15, 15, 15, 15, 15], rows: s1, merges: m1, heights: h1 },
      { name: 'รายบุคคล', noGrid: true, fit: true, freeze: 3, filter: true, headerRow: 3, widths: [6, 30, 13, 15, 14, 15, 12, 46, 13, 30, 16, 40], rows: s2, merges: ['A1:L1', 'A2:L2'], heights: { 1: 28, 3: 32 }, cf: cf2 },
      { name: 'ไม่เกี่ยวกับงาน ช่วงไหน', noGrid: true, fit: true, freeze: 3, filter: true, headerRow: 3, widths: [30, 13, 15, 26, 18, 34, 11, 12, 12], rows: s3, merges: m3, heights: { 1: 28, 2: 30, 3: 30 }, cf: cf3 },
    ];
    if (unk.length) sheets.push({ name: 'ไม่ระบุเจ้าของ', noGrid: true, fit: true, freeze: 3, filter: true, headerRow: 3, widths: [40, 15, 13, 15, 13, 50], rows: s4, merges: ['A1:F1', 'A2:F2'], heights: { 1: 28, 3: 30 } });
    save(XL.book(sheets), `internet-report-simple_${fileTag(r)}.xlsx`, doc);
  };
