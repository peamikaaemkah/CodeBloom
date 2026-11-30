# CodeBloom — Adaptive Learning System for Object-Oriented Programming (OOP)

ระบบ Web Application สนับสนุนการเรียนรู้แบบปรับตัว (Adaptive Learning System) สำหรับรายวิชาการเขียนโปรแกรมเชิงวัตถุ (OOP) พัฒนาต่อยอดจากโครงสร้างเดิม `Projectjob_CodeBloom`

## Tech Stack
- **Frontend:** Angular 21, TypeScript, HTML5, CSS3, Bootstrap 5 + Tailwind CSS (คงหน้า Home เดิม)
- **Backend:** Node.js, Express.js, Prisma ORM, JWT Authentication
- **Database:** PostgreSQL
- **AI Integration:** Gemini API (แยกส่วนใน `services/ai.service.js` พร้อมระบบ Fallback)

## 1. การติดตั้งและรันระบบ (Installation & Setup)
1. **Database (PostgreSQL):**
   - รัน Docker: `cd CodeBloom && docker-compose up -d` หรือใช้ PostgreSQL ในเครื่องสร้างฐานข้อมูลชื่อ `codebloom_db`
2. **Backend Setup:**
   ```bash
   cd CodeBloom/backend
   cp .env.example .env
   npm install
   npx prisma generate
   npx prisma db push
   node prisma/seed.js
   npm run dev
   ```
3. **Frontend Setup:**
   ```bash
   cd CodeBloom/frontend
   npm install
   npm start
   ```
4. **เข้าใช้งาน:**
   - เปิดเบราว์เซอร์ที่ `http://localhost:4200`
   - **บัญชีทดสอบระบบ (System Seed):**
     - **Admin / Teacher:** `admin@codebloom.local` / `Admin@1234`
     - **Learner (Student):** `pemika@gmail.com` / `admin123`
