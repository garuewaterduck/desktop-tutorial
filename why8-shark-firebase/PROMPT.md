ช่วยเอาเกมใหม่ "Why8 · SHARK 🦈" ขึ้นเว็บ why8-game.web.app ที่ path `/shark/` (เกมอยู่ในไฟล์ zip ที่แนบมา: โฟลเดอร์ `shark/`)

## เกี่ยวกับตัวเกม
- เป็นไฟล์หน้าเว็บล้วน (HTML/CSS/JS ไม่มี build step) ใช้ Firebase Realtime Database ซิงก์ห้องเล่นหลายคน ผ่าน compat SDK
- ไฟล์: `index.html`, `style.css`, `app.js` (หน้าจอ+เน็ตเวิร์ก), `game.js` (กติกา), `localdb.js` (ฐานข้อมูลจำลองไว้เทสต์), `firebase-config.js` (ที่ต้องกรอก)
- ข้อมูลทั้งหมดอยู่ใต้ path `shark/rooms/{CODE}/` (meta, members, game, actions, chat) ไม่ไปยุ่งกับ path ของเกมอื่น
- ไม่มีเซิร์ฟเวอร์: เบราว์เซอร์ของหัวหน้าห้องเป็นคนรันกติกา ถ้าหัวหน้าห้องหลุด คนถัดไปรับช่วงต่อเอง (ผมเทสต์แล้ว)
- **ห้ามแก้กติกาใน game.js / app.js** นอกจากจำเป็นต้องปรับให้เข้ากับการตั้งค่า Firebase ของเว็บ

## สิ่งที่ต้องทำ
1. ดูโปรเจกต์เว็บ why8-game ก่อน: public dir อยู่ไหน (ดู `firebase.json`), หน้า `/dance/` ใช้ Firebase ยังไง (config, SDK แบบ compat หรือ modular, Realtime Database หรือ Firestore)
2. ก๊อปโฟลเดอร์ `shark/` ไปไว้ใน public dir ข้างๆ `dance/` → จะได้ URL `/shark/`
3. กรอก `shark/firebase-config.js` ให้เป็น config เดียวกับที่เว็บใช้ (`window.SHARK_FIREBASE_CONFIG = { ... }`) **ต้องมี `databaseURL`**
   - ถ้าโปรเจกต์ยังไม่มี Realtime Database (เช่น dance ใช้ Firestore) ให้บอกฉันไปสร้างใน Firebase Console → Build → Realtime Database → Create database แล้วเอา URL มาใส่
   - ถ้าเว็บโหลด Firebase compat SDK เวอร์ชันอื่นอยู่แล้ว ตั้ง `window.SHARK_FIREBASE_VERSION = 'เวอร์ชันนั้น'` ใน firebase-config.js ให้ตรงกัน
4. Rules ของ Realtime Database: ต้องให้อ่าน/เขียน `shark/` ได้ เช่น
   ```json
   { "rules": { "shark": { ".read": true, ".write": true } } }
   ```
   **รวมเข้ากับ rules เดิม ห้ามเขียนทับ rules ของเกมอื่น** (ถ้าโปรเจกต์มี `database.rules.json` ให้แก้ไฟล์นั้น ถ้าไม่มีและ rules ตั้งไว้ใน Console ให้บอกฉันไปแก้ใน Console แทน อย่า deploy ไฟล์ rules ใหม่ทับ)
5. ถ้าหน้าแรกของเว็บมีรายการเกม (การ์ด/ลิงก์) ให้เพิ่มการ์ด SHARK ลิงก์ไป `/shark/` สไตล์เดียวกับเกมอื่น คำโปรย: "ลงไพ่ห้ามซ้ำ ไม่งั้นโดนฉลามงับ อวัยวะหาย! (2–10 คน)"
6. Deploy: `firebase deploy --only hosting` (เพิ่ม `,database` เฉพาะถ้าแก้ `database.rules.json` ในข้อ 4)
7. เทสต์หลัง deploy: เปิด `https://why8-game.web.app/shark/` 2 แท็บ (หรือคอม+มือถือ) → แท็บแรกเปิดห้อง แท็บสองใส่รหัสเข้าห้อง → ต้องเห็นกันในรายชื่อ → กดเริ่ม → ลงไพ่ได้ทั้งสองฝั่ง
   - ถ้าหน้าเข้าห้องขึ้น "โหมดทดลอง" แปลว่ายังอ่าน config ไม่ได้ (ข้อ 3)
   - ถ้ากดเปิดห้องแล้วเงียบ ให้ดู Console ของเบราว์เซอร์ ส่วนใหญ่คือ rules ไม่อนุญาต (ข้อ 4) หรือ databaseURL ผิด
8. commit ไฟล์ที่เพิ่ม/แก้ลง repo ของเว็บ แล้วสรุปให้ฉันว่าแก้อะไรไปบ้าง

## กติกาเกม (ไว้เขียนคำโปรยถ้าต้องใช้)
ผลัดกันลงไพ่เลขใส่ปากฉลามทีละใบ ถ้าลงเลขซ้ำกับที่อยู่ในปาก ฉลามงับ เสียอวัยวะ (ขาซ้าย › ขาขวา › แขนซ้าย › แขนขวา › หัว) เลขที่ลงจะโชว์ 2 วิแล้วคว่ำ ต้องจำเอง บางรอบมีฟันกับดักซ่อนอยู่ ลงจนปากเต็มได้อวัยวะคืน 1 โดนงับหัว = ตกรอบ คนสุดท้ายที่รอดชนะ
