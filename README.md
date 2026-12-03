# LLLdo KU Roommate

ระบบจับคู่เพื่อนร่วมห้องพักสำหรับบุคลากร (ไม่รวมระบบจัดการกิจกรรมสัมมนา)

## Stack
- Next.js App Router + TypeScript
- Google OAuth ผ่าน Auth.js
- Google Sheets + Google Apps Script เป็น API/ฐานข้อมูล
- Gmail notification ผ่าน MailApp

## 1) ติดตั้ง
```bash
npm install
cp .env.example .env.local
npm run dev
```

## 2) ตั้งค่า Google OAuth
สร้าง OAuth Client ใน Google Cloud Console โดยเพิ่ม Authorized redirect URI:
`https://YOUR_DOMAIN/api/auth/callback/google`
และสำหรับ local:
`http://localhost:3000/api/auth/callback/google`

กำหนด `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_SECRET` ใน Vercel และ .env.local

## 3) ตั้งค่า Apps Script
1. สร้าง Google Sheet ใหม่
2. เปิด Extensions > Apps Script แล้ววางไฟล์ `google-apps-script/Code.gs`
3. ตั้ง Script Properties:
   - `SPREADSHEET_ID` = ID ของ Google Sheet
   - `ADMIN_EMAILS` = อีเมลผู้ดูแล คั่นด้วย comma
   - `ALLOWED_DOMAIN` = โดเมนองค์กร เช่น `ku.th` (เว้นว่างหากไม่จำกัดโดเมน)
4. Deploy > New deployment > Web app
   - Execute as: Me
   - Who has access: Anyone
5. นำ URL /exec มาใส่ `APPS_SCRIPT_URL`

หมายเหตุ: API ตรวจสอบ Google ID token ฝั่ง Apps Script ด้วย Google tokeninfo และตรวจโดเมนที่อนุญาตได้

## 4) Environment variables
ดู `.env.example`

## ฟังก์ชันในรุ่นเริ่มต้น
- Google sign-in
- ดูรายชื่อบุคลากรที่ยังพร้อมจับคู่
- ส่งคำขอ / ยืนยัน / ปฏิเสธ / ยกเลิกคำขอ
- จับคู่สำเร็จเมื่อทั้งสองฝ่ายยืนยัน
- Admin เพิ่ม/แก้ไข/ปิดใช้งานบุคลากร และดูรายการจับคู่
- บันทึก AuditLog และส่งอีเมลแจ้งเตือน

## ความปลอดภัยและข้อจำกัด
- ใช้ Google OAuth ไม่เก็บรหัสผ่าน
- จำกัดอีเมลด้วย ALLOWED_DOMAIN และ ADMIN_EMAILS
- ทุกการเปลี่ยนสถานะใช้ LockService ป้องกัน race condition ใน Apps Script
- ห้ามใส่ secret ใน source code; ตั้งค่าใน Vercel Environment Variables / Script Properties
- Google Sheets เหมาะกับระบบขนาดเล็กถึงกลาง หากมีผู้ใช้พร้อมกันจำนวนมากควรย้ายไปฐานข้อมูล transactional
- ผู้ดูแลควรตรวจสอบนโยบายข้อมูลส่วนบุคคลและสิทธิ์การเข้าถึงรูปภาพก่อนเปิดใช้งานจริง
