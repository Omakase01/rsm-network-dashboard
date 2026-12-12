# RSM Network — แดชบอร์ดการใช้งานอินเทอร์เน็ต

- หน้าเว็บ: GitHub Pages (ไฟล์ในโฟลเดอร์นี้) — ต้องล็อกอินด้วยรหัสผ่านแดชบอร์ดก่อนจึงเห็นข้อมูล
- API + ที่เก็บข้อมูล: Supabase (Edge Function `api` + ตาราง `store_docs` และตารางประวัติ)
- ข้อมูลเครือข่าย รายชื่อพนักงาน รหัสผ่าน และโทเคน **ไม่ได้เก็บใน repo นี้**

## โครงสร้าง
| ส่วน | ที่อยู่ |
|---|---|
| หน้าเว็บ | `index.html`, `app.js`, `kinds.js`, `report-export.js`, `report-simple-xlsx.js`, `ui-tweaks.js`, `api-shim.js` |
| API | `supabase/functions/api/` (ต้นฉบับ `index.ts` + handler เดิมจาก Vercel, `bundle.js` = ไฟล์รวมที่ Edge Function โหลด) |
| ชื่อ/กลุ่มเครื่อง | เก็บใน Supabase `store_docs` path `config/known-devices.json`, `config/report-roles.json` |

## Secrets (Supabase → Edge Functions → Secrets)
- `FORTIGATE_INGEST_TOKEN` — ค่าเดียวกับใน `config.ps1` ของ Agent และ Apps Script
- `DASHBOARD_PASSWORD` — รหัสผ่านเข้าแดชบอร์ด
