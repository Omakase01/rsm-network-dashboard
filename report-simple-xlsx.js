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

    // ---------- นาทีที่ใช้แอปไม่เกี่ยวกับงาน (Agent v3.4+ → API people[].nonwork_minutes)
    const keyOf = (p) => p.tracking_key || p.mac;
    const shortApp = (nm) => String(nm).replace(/^Meta \(Facebook \/ Instagram \/ WhatsApp\)$/, 'Meta (FB/IG/WA)');
    const exKeys = new Set(D.exPeople.map((x) => keyOf(x.p)));
    const whoByKey = new Map([...D.named, ...D.unnamed].map((x) => [keyOf(x.p), x]));
    const hasMinutes = r.people.some((p) => (p.nonwork_minutes || []).length);
    // นับว่าใช้แอปไม่เกี่ยวกับงาน เฉพาะคนที่ใช้รวมเกินเกณฑ์ (ค่าเริ่มต้น 10 MB) — ต่ำกว่านั้นไม่แสดงเป็นประเด็น
    // เกณฑ์: แอปไม่เกี่ยวกับงานรวมทุกแอป ≥ 10 MB หรือ แอปใดแอปหนึ่ง ≥ 5 MB
    const NW_APP_MIN = 5 * MB;
    const nwHit = (p) => n(p.nonwork_bytes) >= nwMin(r) || Math.max(0, ...(p.nonwork_providers || []).map((e) => n(e.bytes))) >= NW_APP_MIN;
    const nwRule = () => `รวมทุกแอปเกิน ${bytes(nwMin(r))} หรือแอปเดียวเกิน ${bytes(NW_APP_MIN)}`;
    const nwMinsOf = (p) => (nwHit(p) ? (p.nonwork_minutes || []) : []);
    const MS = new Map(); const hourStat = new Map();
    // นาทีรวมต่อชั่วโมง: ใช้รายการ '*' จาก Agent v3.4.1+ (นาทีที่ใช้แอปใดก็ได้ นับครั้งเดียว) ถ้าไม่มีใช้ผลรวมรายแอปแต่ไม่เกิน 60
    const hourTotals = (list) => {
      const m = new Map();
      (list || []).forEach(([t, name, mins]) => {
        const k = String(t).slice(0, 13); const e = m.get(k) || { star: null, sum: 0 };
        if (name === '*') e.star = n(mins); else e.sum += n(mins);
        m.set(k, e);
      });
      const out = new Map(); m.forEach((e, k) => out.set(k, e.star != null ? e.star : Math.min(60, e.sum))); return out;
    };
    r.people.forEach((p) => {
      const st = { total: 0, apps: new Map(), hours: hourTotals(nwMinsOf(p)) };
      st.hours.forEach((v) => { st.total += v; });
      nwMinsOf(p).forEach(([t, name, mins, first, last]) => {
        const m = n(mins); if (!m || name === '*') return;
        const a = st.apps.get(name) || { mins: 0, spans: [] }; a.mins += m; a.spans.push(`${first}–${last}`); st.apps.set(name, a);
        if (exKeys.has(keyOf(p))) return;
        const hk = String(t).slice(0, 13);
        const h = hourStat.get(hk) || { people: new Set(), mins: 0, apps: new Map() };
        h.people.add(keyOf(p)); h.apps.set(name, (h.apps.get(name) || 0) + m); hourStat.set(hk, h);
      });
      if (!exKeys.has(keyOf(p))) st.hours.forEach((v, hk) => { const h = hourStat.get(hk); if (h) h.mins += v; });
      MS.set(keyOf(p), st);
    });
    // ชื่อที่แยกเครื่องได้: เครื่องที่ไม่รู้เจ้าของ (มือถือ MAC สุ่ม) ต่อท้าย MAC และ IP
    const labelOf = (x) => x.w.name || [x.w.title, x.p.mac ? `…${String(x.p.mac).slice(-8)}` : '', (x.p.ips || [])[0] || ''].filter(Boolean).join(' · ');
    // แยกเป็นคอลัมน์ให้อ่านง่าย: ชื่อ | รหัสพนักงาน | เครื่อง / IP
    const nameOf = (x) => x.w.name || (x.w.title && x.w.host && x.w.title === x.w.host ? `${x.w.title} (ยังไม่ทราบผู้ใช้)` : (x.w.title || 'ไม่ทราบชื่อเครื่อง'));
    const idOf = (x) => x.w.id || '—';
    const devOf = (x) => { const ip = (x.p.ips || [])[0] || ''; return x.w.name ? [x.w.host, ip].filter(Boolean).join(' · ') : [ip, x.p.mac ? `MAC …${String(x.p.mac).slice(-8)}` : ''].filter(Boolean).join(' · '); };
    const minsOf = (x) => (MS.get(keyOf(x.p)) || { total: 0 }).total;
    const appsText = (st, max = 3) => [...st.apps.entries()].sort((a, b) => b[1].mins - a[1].mins).slice(0, max)
      .map(([nm, a]) => `${shortApp(nm)} ${a.mins} นาที (${a.spans.slice(0, 3).join(', ')}${a.spans.length > 3 ? ' …' : ''})`).join(' · ');
    const multiDayR = new Set(r.people.flatMap((p) => (p.hourly || []).map((h) => String(h.t).slice(0, 10)))).size > 1;
    const hourLabel = (hk) => `${multiDayR ? `${thaiDate(hk.slice(0, 10), false)} ` : ''}${hk.slice(11, 13)}:00–${String(+hk.slice(11, 13) + 1).padStart(2, '0')}:00`;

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
    push([S(`รู้ชื่อผู้ใช้ ${fmtN.format(D.named.length)} · ไม่ระบุ ${fmtN.format(D.unnamed.length)}`, 9), E(9), S(`ช่วง ${fmtN.format(n(r.hours))} ชั่วโมง`, 9), E(9), S(`เกิน ${bytes(offMin(r))}${exNote}`, 9), E(9), S(`รวม > ${bytes(nwMin(r))} หรือแอปเดียว > ${bytes(NW_APP_MIN)}${exNote}`, 9), E(9)], 22, ['A#:B#', 'C#:D#', 'E#:F#', 'G#:H#']);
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
    push([S('ใครใช้แอปไม่เกี่ยวกับงานนานที่สุด (นาที)', 19)], 26, ['A#:H#']);
    if (!hasMinutes) {
      push([S('ยังไม่มีข้อมูลนาทีในช่วงนี้ — ต้องรีสตาร์ท Agent เป็น v3.4 ก่อน (ดูปริมาณ MB ได้ในแผ่น "รายบุคคล")', 23), E(23), E(23), E(23), E(23), E(23), E(23), E(23)], 30, ['A#:H#']);
    } else {
      const top = [...D.named, ...D.unnamed].filter((x) => !x.ex && minsOf(x) > 0).sort((a, b) => minsOf(b) - minsOf(a)).slice(0, 10);
      if (!top.length) push([S('ไม่พบการใช้แอปไม่เกี่ยวกับงาน (ไม่นับเปิดสั้น ๆ / เบื้องหลัง)', 23), E(23), E(23), E(23), E(23), E(23), E(23), E(23)], 26, ['A#:H#']);
      else {
        push([S('อันดับ', 17), S('ชื่อ', 17), E(17), S('รหัสพนักงาน', 17), S('รวม (นาที)', 17), S('ใช้อะไร กี่นาที ช่วงไหน', 17), E(17), E(17)], 28, ['B#:C#', 'F#:H#']);
        const first = s1.length + 1;
        top.forEach((x, i) => {
          const txt = appsText(MS.get(keyOf(x.p)));
          push([S(i + 1, 13), S(x.w.name ? nameOf(x) : `${nameOf(x)}\n${devOf(x)}`, 11), E(28), S(idOf(x), 11), S(minsOf(x), 13), S(txt, 11), E(11), E(11)], Math.max(x.w.name ? 24 : 40, lines(txt, 45) * 16 + 8), ['B#:C#', 'F#:H#']);
        });
        cf1.push(`<conditionalFormatting sqref="E${first}:E${s1.length}"><cfRule type="dataBar" priority="2"><dataBar><cfvo type="num" val="0"/><cfvo type="max"/><color rgb="FFFF9F0A"/></dataBar></cfRule></conditionalFormatting>`);
      }
      gap(); gap();
      push([S('ช่วงเวลาที่มีคนใช้แอปไม่เกี่ยวกับงานมากที่สุด', 19)], 26, ['A#:H#']);
      const hs = [...hourStat.entries()].sort((a, b) => b[1].mins - a[1].mins).slice(0, 6);
      if (!hs.length) push([S('ไม่พบ', 23), E(23), E(23), E(23), E(23), E(23), E(23), E(23)], 26, ['A#:H#']);
      else {
        push([S('ช่วงเวลา', 17), E(17), S('จำนวนคน', 17), S('รวม (นาที)', 17), S('แอปที่ใช้มาก', 17), E(17), E(17), E(17)], 28, ['A#:B#', 'E#:H#']);
        hs.forEach(([hk, h]) => {
          const apps = [...h.apps.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([nm, m]) => `${shortApp(nm)} ${m} นาที`).join(' · ');
          push([S(hourLabel(hk), 21), E(21), S(h.people.size, 13), S(h.mins, 13), S(apps, 11), E(11), E(11), E(11)], 24, ['A#:B#', 'E#:H#']);
        });
      }
    }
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
    function adviceOf(x) {
      const p = x.p; const st = MS.get(keyOf(p)) || { total: 0, apps: new Map() };
      if (x.ex) return `${(x.role && x.role.group) || 'ยกเว้น'} — ${(x.role && x.role.note) || 'ใช้งานมากตามหน้าที่'} (ไม่นับเป็นประเด็น)`;
      const parts = [];
      if (st.total) parts.push(`ใช้แอปไม่เกี่ยวกับงานรวม ${st.total} นาที: ${appsText(st, 2)}`);
      else if (nwHit(p)) parts.push(`พบการใช้ ${(p.nonwork_providers || []).slice(0, 2).map((e) => `${shortApp(e.name)} ${bytes(e.bytes)}`).join(', ')} (ไม่มีข้อมูลนาทีของช่วงนี้)`);
      if (x.off) parts.push(`ใช้นอกเวลางาน ${bytes(p.off_hours_bytes)} (${spanText(p.off_hours_first, p.off_hours_last)})`);
      if (!parts.length) return 'ใช้งานในเวลางานตามปกติ';
      const lvl = st.total >= 60 ? 'ควรพูดคุย' : st.total >= 20 || x.flag ? 'ควรติดตาม' : 'รับทราบ';
      return `${lvl} — ${parts.join(' · ')}`;
    }
    const head = ['#', 'ชื่อ', 'รหัสพนักงาน', 'สถานะ', 'ใช้งานรวม', 'ไม่เกี่ยวกับงาน', '% ไม่เกี่ยวกับงาน', 'นาทีที่ใช้แอปไม่เกี่ยวกับงาน', 'บริการที่ไม่เกี่ยวกับงาน (มากสุด 3 อันดับ)', 'นอกเวลางาน', 'ช่วงนอกเวลางาน', 'ชั่วโมงที่ใช้มากที่สุด', 'สรุป / ข้อแนะนำ'];
    const people = D.named.map((x, i) => {
      const p = x.p; const nw = n(p.nonwork_bytes);
      return [S(i + 1, 13), S(x.w.name, 21), S(x.w.id || '', 11), S(stT(x), stS(x)), S(mbv(p.bytes), 12), S(mbv(nw), 12), S(n(p.bytes) ? nw / n(p.bytes) : 0, 18), S(hasMinutes ? minsOf(x) : '—', 13),
        S((p.nonwork_providers || []).slice(0, 3).map((e) => `${e.name} ${bytes(e.bytes)}`).join(', ') || '—', 11),
        S(mbv(p.off_hours_bytes), 12), S(x.off ? spanText(p.off_hours_first, p.off_hours_last) : '—', 11), S(peak(p) || '—', 11),
        S(adviceOf(x), 11)];
    });
    const s2 = [[S(`รายบุคคล (${fmtN.format(D.named.length)} คน) — เรียงคนที่ควรตรวจสอบไว้ก่อน`, 19)], [S(`${windowText(r)} · หน่วย MB · กดลูกศรที่หัวตารางเพื่อกรอง/เรียง`, 8)], head.map((h) => S(h, 17)), ...people];
    const last2 = s2.length;
    const h2 = { 1: 28, 3: 32 }; s2.slice(3).forEach((row, i) => { const t = String((row[row.length - 1] || {}).v || ''); h2[i + 4] = Math.max(22, Math.ceil(t.length / 85) * 16 + 6); });
    const cf2 = last2 > 3 ? [`<conditionalFormatting sqref="E4:E${last2}"><cfRule type="dataBar" priority="1"><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="FF5B9BD5"/></dataBar></cfRule></conditionalFormatting>`,
      `<conditionalFormatting sqref="F4:F${last2}"><cfRule type="dataBar" priority="2"><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="FFFF9F0A"/></dataBar></cfRule></conditionalFormatting>`] : [];

    // ---------- แผ่น 3: เวลาไหนทำงาน / เวลาไหนเข้าแอปไม่เกี่ยวกับงาน — รายชั่วโมงเสมอ (ผู้ใช้ขอ 2026-12-14)
    // แถว = คน × วัน, คอลัมน์ = ชั่วโมง (เฉพาะชั่วโมงที่มีข้อมูลในช่วงรายงาน)
    // ใช้ people[].nonwork_minutes จาก API: [ 'YYYY-MM-DD HH:00', บริการ, นาที, 'HH:MM' แรก, 'HH:MM' สุดท้าย, bytes ]
    // นาที = นาทีที่มีข้อมูลของบริการนั้นจริง (Agent v3.4+) ความละเอียดประมาณ ±1–2 นาที
    const hourSet = new Set(); const daySet = new Set();
    r.people.forEach((p) => (p.hourly || []).forEach((h) => { if (n(h.bytes)) { hourSet.add(String(h.t).slice(11, 13)); daySet.add(String(h.t).slice(0, 10)); } }));
    const hours = [...hourSet].sort();
    // วันที่มีข้อมูลนาทีจริง (Agent v3.4+) — วันอื่นยังไม่มีรายละเอียด ห้ามสรุปว่า "ทำงานปกติ"
    const daysWithMin = new Set();
    r.people.forEach((p) => (p.nonwork_minutes || []).forEach((e) => daysWithMin.add(String(e[0]).slice(0, 10))));
    const noMinuteDays = [...daySet].filter((d) => !daysWithMin.has(d)).sort();
    const multiDay = daySet.size > 1;
    const wh = r.workHours || {};
    const isWorkAt = (date, hh) => {
      const [y, mo, d] = date.split('-').map(Number); const wd = (new Date(Date.UTC(y, mo - 1, d)).getUTCDay() + 6) % 7;
      const h = Number(hh); return (wh.days || [0, 1, 2, 3, 4, 5]).includes(wd) && h >= parseInt(wh.start || '08', 10) && h < parseInt(wh.end || '17', 10);
    };
    const shortName = (nm) => String(nm).replace(/^Meta \(Facebook \/ Instagram \/ WhatsApp\)$/, 'Meta (FB/IG/WA)');
    const minRows = [];
    [...D.named, ...D.unnamed].forEach((x) => {
      const p = x.p; const nm = Array.isArray(p.nonwork_minutes) ? nwMinsOf(p) : null;
      const days = new Map(); // date -> {used: Map(hh->bytes), mins: Map(hh->min), apps: Map(name->{mins, spans})}
      const dayOf = (date) => { let d = days.get(date); if (!d) { d = { used: new Map(), mins: new Map(), apps: new Map() }; days.set(date, d); } return d; };
      (p.hourly || []).forEach((h) => { if (n(h.bytes)) { const d = dayOf(String(h.t).slice(0, 10)); const hh = String(h.t).slice(11, 13); d.used.set(hh, (d.used.get(hh) || 0) + n(h.bytes)); } });
      hourTotals(nm).forEach((v, hk) => { if (v) dayOf(hk.slice(0, 10)).mins.set(hk.slice(11, 13), v); });
      (nm || []).forEach(([t, name, mins, first, last]) => {
        const m = n(mins); if (!m || name === '*') return;
        const d = dayOf(String(t).slice(0, 10));
        const a2 = d.apps.get(name) || { mins: 0, spans: [] }; a2.mins += m; a2.spans.push(`${first}–${last}`); d.apps.set(name, a2);
      });
      [...days.keys()].sort().forEach((date) => {
        const d = days.get(date);
        const legacy = !nm || !daysWithMin.has(date);
        const total = [...d.mins.values()].reduce((s2, v) => s2 + v, 0);
        if (!x.w.name && !total) return; // เครื่องไม่ระบุเจ้าของ แสดงเฉพาะที่มีการใช้แอปไม่เกี่ยวกับงาน
        const cells = hours.map((hh) => {
          const m = d.mins.get(hh);
          if (m) return S(`ไม่เกี่ยวกับงาน ${m} น.`, 14);
          if (!d.used.get(hh)) return S('ไม่ได้ใช้เน็ต', 11);
          if (legacy) return S('ใช้งาน', 11);
          return isWorkAt(date, hh) ? S('ทำงาน', 15) : S('ใช้นอกเวลา', 11);
        });
        const apps = [...d.apps.entries()].sort((a3, b3) => b3[1].mins - a3[1].mins);
        const nwList = (p.nonwork_providers || []).filter((e) => n(e.bytes) >= 0.5 * MB).slice(0, 3).map((e) => `${e.name} ${bytes(e.bytes)}`).join(', ');
        const remark = legacy ? `ยังไม่มีรายละเอียดนาทีของวันนี้ (Agent ยังไม่อัปเดตเป็น v3.4)${nwList ? ` · พบ: ${nwList}` : ''}`
          : apps.length ? apps.map(([name, a3]) => `${shortName(name)} ${a3.mins} นาที (${a3.spans.join(', ')})`).join(' · ')
          : n(p.nonwork_bytes) >= 0.1 * MB ? `ทำงานปกติ · ใช้แอปไม่เกี่ยวกับงานเล็กน้อย ${bytes(p.nonwork_bytes)} (ไม่ถึงเกณฑ์ ${nwRule()} ไม่นับ)` : 'ทำงานปกติ ไม่พบการใช้แอปไม่เกี่ยวกับงาน';
        minRows.push({ total, nwb: n(p.nonwork_bytes), name: labelOf(x), key: p.tracking_key || p.mac || (x.w.name || x.w.title), date,
          row: [S(nameOf(x), 21), S(idOf(x), 11), S(devOf(x), 11), S(stT(x), stS(x)), ...(multiDay ? [S(thaiDate(date, false), 11)] : []), ...cells, S(total, 13), S(remark, 11)],
          lines: Math.max(1, Math.ceil(remark.length / 70)) });
      });
    });
    // เรียง: คนที่รวมนาทีทั้งช่วงมากก่อน แล้วเรียงวัน
    const personTotal = new Map(); minRows.forEach((e) => personTotal.set(e.key, (personTotal.get(e.key) || 0) + e.total * 1e12 + e.nwb));
    minRows.sort((a2, b2) => (personTotal.get(b2.key) - personTotal.get(a2.key)) || a2.name.localeCompare(b2.name) || String(a2.key).localeCompare(String(b2.key)) || a2.date.localeCompare(b2.date));
    const lead = multiDay ? 5 : 4;
    const s3 = [[S('เวลาไหนทำงาน / เวลาไหนเข้าแอปไม่เกี่ยวกับงาน (รายชั่วโมง)', 19)],
      ...(noMinuteDays.length ? [[S(`⚠ ${noMinuteDays.map((d) => thaiDate(d, false)).join(', ')}: ยังไม่มีข้อมูลนาที (ต้องรีสตาร์ท Agent เป็น v3.4) — ช่องจะแสดง "ใช้งาน" และหมายเหตุแสดงบริการที่พบแทน`, 20)]] : []),
      [S(`${windowText(r)} · ช่อง "ไม่เกี่ยวกับงาน X น." = จำนวนนาทีในชั่วโมงนั้นที่มีการใช้แอปไม่เกี่ยวกับงาน (ไม่เกิน 60, นาทีที่ใช้หลายแอปพร้อมกันนับครั้งเดียว, ความละเอียดประมาณ ±1–2 นาที) · "ทำงาน" = ใช้เน็ตแต่ไม่พบแอปไม่เกี่ยวกับงาน · "ไม่ได้ใช้เน็ต" = ไม่มีข้อมูลการใช้งานเลยในชั่วโมงนั้น (ปิดเครื่อง / ไม่ได้ต่อ WiFi / ออกนอกสถานที่) · หมายเหตุแยกนาทีรายแอป · นับเฉพาะคนที่ใช้แอปไม่เกี่ยวกับงาน${nwRule()} · เปิดสั้น ๆ / แอปที่ทำงานเบื้องหลังไม่นับ · เวลางาน ${D.cfg.text} · ปริมาณ TikTok/YouTube/Facebook อาจต่ำกว่าจริง`, 8)],
      [S('ชื่อ', 17), S('รหัสพนักงาน', 17), S('เครื่อง / IP', 17), S('สถานะ', 17), ...(multiDay ? [S('วันที่', 17)] : []), ...hours.map((hh) => S(`${hh}:00`, 17)), S('รวม (นาที)', 17), S('หมายเหตุ: ใช้อะไร กี่นาที ช่วงไหน', 17)],
      ...minRows.map((e) => e.row)];
    function col3(i) { let c = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) c = String.fromCharCode(65 + ((i - 1) % 26)) + c; return c; }
    const lastCol3 = col3(lead + hours.length + 1); const last3 = s3.length;
    const off3 = noMinuteDays.length ? 1 : 0; const hdr3 = 3 + off3;
    const m3 = [`A1:${lastCol3}1`, `A2:${lastCol3}2`, ...(off3 ? [`A3:${lastCol3}3`] : [])];
    const h3 = { 1: 28, 2: 30, [hdr3]: 30 }; if (off3) h3[3] = 30; minRows.forEach((e, i) => { h3[i + hdr3 + 1] = Math.max(22, e.lines * 16 + 6); });
    const totCol = col3(lead + hours.length);
    const cf3 = minRows.length ? [`<conditionalFormatting sqref="${totCol}${hdr3 + 1}:${totCol}${last3}"><cfRule type="dataBar" priority="1"><dataBar><cfvo type="num" val="0"/><cfvo type="max"/><color rgb="FFFF9F0A"/></dataBar></cfRule></conditionalFormatting>`] : [];
    const widths3 = [28, 13, 24, 14, ...(multiDay ? [14] : []), ...hours.map(() => 19), 11, 70];

    // ---------- แผ่น 4: เครื่องไม่ระบุเจ้าของ
    const unk = D.unnamed.slice().sort((a, b) => n(b.p.bytes) - n(a.p.bytes));
    const s4 = [[S(`เครื่องที่ยังไม่ระบุเจ้าของ (${fmtN.format(unk.length)} เครื่อง)`, 19)], [S('ส่วนใหญ่เป็นมือถือหรืออุปกรณ์ที่ยังไม่ได้ลงทะเบียน MAC ในรายชื่อพนักงาน', 8)],
      ['เครื่อง', 'IP', 'MAC', 'สถานะ', 'ใช้งานรวม', 'ไม่เกี่ยวกับงาน', 'นอกเวลางาน', 'บริการที่ไม่เกี่ยวกับงาน'].map((h) => S(h, 17)),
      ...unk.map((x) => [S(nameOf(x), 11), S((x.p.ips || [])[0] || '—', 11), S(x.p.mac || '—', 11), S(stT(x), stS(x)), S(mbv(x.p.bytes), 12), S(mbv(x.p.nonwork_bytes), 12), S(mbv(x.p.off_hours_bytes), 12), S((x.p.nonwork_providers || []).slice(0, 3).map((e) => `${e.name} ${bytes(e.bytes)}`).join(', ') || '—', 11)])];

    const sheets = [
      { name: 'สรุป', noGrid: true, fit: 'page', portrait: true, cf: cf1, widths: [15, 15, 15, 15, 15, 15, 15, 15], rows: s1, merges: m1, heights: h1 },
      { name: 'รายบุคคล', noGrid: true, fit: true, freeze: 3, filter: true, headerRow: 3, widths: [6, 30, 13, 15, 14, 15, 12, 14, 46, 13, 30, 16, 70], rows: s2, merges: ['A1:M1', 'A2:M2'], heights: h2, cf: cf2 },
      { name: 'ทำงาน-ไม่เกี่ยวกับงาน รายชม.', noGrid: true, fit: true, freeze: hdr3, filter: true, headerRow: hdr3, widths: widths3, rows: s3, merges: m3, heights: h3, cf: cf3 },
    ];
    if (unk.length) sheets.push({ name: 'ไม่ระบุเจ้าของ', noGrid: true, fit: true, freeze: 3, filter: true, headerRow: 3, widths: [34, 15, 19, 15, 13, 15, 13, 50], rows: s4, merges: ['A1:H1', 'A2:H2'], heights: { 1: 28, 3: 30 } });
    save(XL.book(sheets), `internet-report-simple_${fileTag(r)}.xlsx`, doc);
  };
