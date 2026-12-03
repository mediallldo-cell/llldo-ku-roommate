# LLLdo KU Roommate

ระบบจับคู่เพื่อนร่วมห้องพักสำหรับบุคลากร (ไม่รวมระบบจัดการกิจกรรมสัมมนา)

## เทคโนโลยี
- Next.js App Router + TypeScript
- Google OAuth ผ่าน Auth.js
- Google Sheets เป็นแหล่งเก็บข้อมูล
- Google Apps Script แบบ Standalone เป็น API และส่งอีเมลผ่าน MailApp
- Deploy เว็บไซต์บน Vercel

## 1. ติดตั้งและรันในเครื่อง
ต้องใช้ Node.js 20.9.0 ขึ้นไป

```bash
npm install
cp .env.example .env.local
npm run dev
```

## 2. ตั้งค่า Google OAuth
สร้าง OAuth Client ใน Google Cloud Console และเพิ่ม Authorized redirect URI:
- Local: `http://localhost:3000/api/auth/callback/google`
- Production: `https://YOUR_DOMAIN/api/auth/callback/google`

กำหนดค่าต่อไปนี้ใน `.env.local` และ Vercel Environment Variables:
- `AUTH_GOOGLE_ID`
- `AUTH_GOOGLE_SECRET`
- `AUTH_SECRET`
- `ALLOWED_EMAIL_DOMAIN` (เช่น `ku.th`)

## 3. ตั้งค่า Google Sheet
1. สร้าง Google Sheet ใหม่
2. คัดลอก Spreadsheet ID จาก URL รูปแบบ `https://docs.google.com/spreadsheets/d/SPREADSHEET_ID/edit`
3. แชร์ Sheet ให้บัญชี Google ที่ใช้เป็นเจ้าของ/รัน Apps Script มีสิทธิ์แก้ไข

## 4. ตั้งค่า Apps Script แบบ Standalone
1. เปิด [Google Apps Script](https://script.google.com/) และเปิดโปรเจกต์ Standalone ที่ต้องการใช้
2. เปิดไฟล์ `Code.gs` ใน Repository นี้ แล้วคัดลอกเนื้อหาทั้งหมดไปวางใน Apps Script
3. ไปที่ Project Settings > Script Properties แล้วเพิ่ม:
   - `SPREADSHEET_ID` = ID ของ Google Sheet ในขั้นตอนที่ 3
   - `API_SECRET` = สุ่ม secret ที่ยาวและคาดเดายาก
   - `ADMIN_EMAILS` = อีเมลผู้ดูแล คั่นหลายอีเมลด้วย comma
   - `PHOTO_FOLDER_ID` = (ไม่บังคับ) ID โฟลเดอร์ Google Drive สำหรับรูปบุคลากร
4. บันทึก แล้วเลือกฟังก์ชัน `setupRoommateSheets` จากแถบด้านบนและกด Run หนึ่งครั้ง เพื่อสร้างชีต Staff, Requests, Pairs และ AuditLog อนุญาตสิทธิ์เมื่อ Google ขอ
5. เลือก Deploy > New deployment > Web app:
   - Execute as: Me
   - Who has access: Anyone
6. กด Deploy และคัดลอก URL ที่ลงท้ายด้วย `/exec`

> หากแก้ไข Code.gs ภายหลัง ให้ไปที่ Deploy > Manage deployments > Edit แล้วเลือก New version ก่อน Deploy อีกครั้ง มิฉะนั้นเว็บไซต์จะยังเรียกใช้โค้ดเวอร์ชันเก่า

## 5. ตั้งค่า Vercel
เพิ่ม Environment Variables:
- `APPS_SCRIPT_URL` = URL Web App ที่ลงท้ายด้วย `/exec`
- `APPS_SCRIPT_API_SECRET` = ค่าเดียวกันกับ Script Property `API_SECRET`
- `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_SECRET`
- `ALLOWED_EMAIL_DOMAIN` = `ku.th` (หรือโดเมนที่องค์กรอนุญาต)
- `ALLOWED_EMAILS` = รายชื่ออีเมลที่อนุญาตแบบเจาะจง คั่นด้วย comma; หากตั้งค่านี้จะใช้แทนการอนุญาตทั้งโดเมน

ห้ามใส่ `API_SECRET` ลงในโค้ดฝั่ง Browser หรือส่งให้ผู้ใช้งานทั่วไป ค่า secret จะถูกส่งจาก API route ฝั่งเซิร์ฟเวอร์เท่านั้น

### ทดลองระบบโดยให้เข้าได้เฉพาะแอดมิน
1. ใน Vercel ตั้ง `ALLOWED_EMAILS` โดยเลือก Environment เป็น `Preview` และใส่อีเมลแอดมินเพียงบัญชีเดียว เช่น `admin@ku.th`
2. ตั้ง Script Property `ADMIN_EMAILS` ใน Apps Script ให้เป็นอีเมลเดียวกัน
3. เพื่อไม่ให้ข้อมูลจริงปนกับข้อมูลทดลอง แนะนำให้ใช้ Google Sheet และ Apps Script แยกสำหรับ Preview แล้วตั้ง `APPS_SCRIPT_URL` และ `APPS_SCRIPT_API_SECRET` ของ Preview ให้ชี้ไปยังชุดทดลอง
4. Deploy Next.js ใหม่ ผู้ใช้อื่นจะเข้าสู่ระบบ Preview ไม่ได้ แม้จะใช้อีเมลในโดเมนเดียวกัน
5. เมื่อทดลองเสร็จ ลบ `ALLOWED_EMAILS` ใน Environment `Preview` หรือปรับรายชื่อให้ตรงกับผู้ใช้จริง แล้ว Redeploy

แอดมินคนเดียวทดสอบการเข้าสู่ระบบ เลือกชื่อตนเอง ส่งคำขอ และยกเลิกคำขอได้ แต่การทดสอบการตอบรับจนจับคู่สำเร็จต้องมีบัญชีผู้รับอีกบัญชีที่อนุญาตชั่วคราวใน `ALLOWED_EMAILS`

## 6. เพิ่มข้อมูลบุคลากร
เพิ่มแถวในชีต Staff โดยใช้หัวคอลัมน์:
`email | name | gender | department | position | photoUrl | active | createdAt | updatedAt | rosterId | sourceId`

คอลัมน์ `gender` ยังคงไว้เพื่อรองรับข้อมูลเดิม แต่ระบบใหม่ไม่ใช้ข้อมูลเพศในการสมัครหรือกรองรายชื่อจับคู่
ตั้งค่า active เป็น TRUE สำหรับบัญชีที่เปิดใช้งาน
ผู้ดูแลนำเข้ารายชื่อและฝ่ายจากเว็บสัมมนาได้ที่ `/admin` แล้วรายชื่อจะแสดงบนหน้าแรกแยกตามฝ่าย ผู้ใช้เข้าสู่ระบบ จากนั้นทำตาม 2 ขั้นตอน: เลือกฝ่ายและชื่อตนเองเพื่อเชื่อมอีเมลจากบัญชี Google โดยอัตโนมัติ แล้วเลือกฝ่ายและชื่อของคนที่ต้องการจับคู่ (ยกเว้นชื่อตนเอง) แม้อีกฝ่ายยังไม่ลงทะเบียนก็เลือกส่งคำขอได้ โดยคำขอจะแสดงให้อีกฝ่ายเมื่อเข้าสู่ระบบและเลือกชื่อตนเองแล้ว

เมื่อ Deploy Apps Script เวอร์ชันใหม่ ระบบจะเพิ่มคอลัมน์ `targetRosterId` ในชีต Requests ให้อัตโนมัติ เพื่อให้คำขอที่ส่งถึงผู้ที่ยังไม่เชื่อมบัญชีแสดงแก่ผู้รับภายหลังได้

> ขั้นตอนเลือกชื่อตนเองไม่ได้ตรวจเทียบชื่อกับชื่อโปรไฟล์ Google ผู้ใช้ที่เข้าสู่ระบบสามารถเลือกชื่อที่ยังไม่เชื่อมบัญชีได้ จึงควรแจ้งผู้ใช้ให้เลือกชื่อของตนเองให้ถูกต้อง

## ฟังก์ชันที่เชื่อมต่อในรุ่นปัจจุบัน
- Google sign-in ผ่าน Auth.js
- เลือกฝ่ายและชื่อบุคลากรที่ยังว่างจากเมนูแบบดอปดาวน์
- ส่งคำขอจับคู่
- ผู้รับคำขอยืนยันหรือปฏิเสธ
- ผู้ส่งยกเลิกคำขอที่ยังรอการตอบรับ
- คำขอถึงผู้ที่ยังไม่ลงทะเบียนจะแสดงในระบบหลังจากผู้รับเชื่อมบัญชี
- บันทึกคู่พักแบบ 2 คนเมื่อยืนยันสำเร็จ
- ผู้ดูแลดูภาพรวม จัดการรายชื่อ เพิ่ม/แก้ไข เปิด/ปิดใช้งาน และส่งออกรายงาน Excel/PDF ที่หน้า `/admin`
- ผู้ดูแลทดลองเลือกคู่จากชื่อใดก็ได้เพื่อดูตัวอย่าง โดยไม่บันทึกข้อมูลหรือส่งอีเมล
- ผู้ดูแลลบรายชื่อได้ โดยระบบลบคำขอและคู่พักที่อ้างถึงรายชื่อนั้นพร้อมกัน
- หน้าแรกใช้เมนูเลือกฝ่ายและชื่อ โดยไม่แสดงทะเบียนบุคลากรทั้งหมด
- หน้า Admin มีเมนูด้านซ้าย รายชื่อคู่ที่ยืนยันแล้ว และการจัดการรายชื่อบุคลากร
- เล่นเสียงตอบรับสั้น ๆ เมื่อกดปุ่มหรือเปลี่ยนตัวเลือกในหน้าแรกและหน้า Admin
- บันทึก AuditLog และส่งอีเมลแจ้งเตือน

## ข้อจำกัดที่ควรทราบ
- โครงสร้างคู่พักในรุ่นนี้ยังรองรับสมาชิก 2 คนต่อคู่เท่านั้น ยังไม่ใช่ระบบจัดห้องแบบหลายคน
- หน้าผู้ดูแลยังไม่มีการลบข้อมูลบุคลากร
- การยืนยันการจับคู่ทำเมื่อผู้รับคำขอกด "ยืนยัน" ซึ่งเป็นการตอบรับของอีกฝ่าย ส่วนผู้ส่งเป็นผู้เริ่มคำขอ
- API ใช้ secret ระหว่าง Next.js server กับ Apps Script และใช้ session จาก Google OAuth เพื่อระบุตัวผู้ใช้ ห้ามเปิดเผย secret
- Google Sheets เหมาะกับระบบขนาดเล็กถึงกลาง หากมีการใช้งานพร้อมกันจำนวนมากควรพิจารณาฐานข้อมูลแบบ transactional
- ตรวจสอบสิทธิ์การเข้าถึงรูปภาพและนโยบายข้อมูลส่วนบุคคลก่อนเปิดใช้จริง
