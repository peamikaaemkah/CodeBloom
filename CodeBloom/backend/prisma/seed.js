const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");
const prisma = new PrismaClient();

async function main() {
  const adminPassword = await bcrypt.hash("admin1234", 10);
  const studentPassword = await bcrypt.hash("123456", 10);

  // สร้างบัญชี Admin และ Student ทดสอบ
  await prisma.user.upsert({
    where: { username: "admin" },
    update: {},
    create: { username: "admin", password: adminPassword, fullName: "ผู้สอน / ผู้ดูแลระบบ", role: "ADMIN" }
  });

  await prisma.user.upsert({
    where: { username: "student01" },
    update: {},
    create: { username: "student01", password: studentPassword, fullName: "นักศึกษาทดสอบ 01", role: "STUDENT" }
  });

  // สร้าง 4 บทเรียนตามเอกสารบทที่ 2
  const chapters = [
    { chapterNo: 1, title: "บทที่ 1 พื้นฐานการเขียนโปรแกรม", bloomLevel: "ความรู้และความเข้าใจ" },
    { chapterNo: 2, title: "บทที่ 2 การควบคุมทิศทางของโปรแกรม", bloomLevel: "การนำไปใช้" },
    { chapterNo: 3, title: "บทที่ 3 อาเรย์และเมธอด", bloomLevel: "การวิเคราะห์" },
    { chapterNo: 4, title: "บทที่ 4 การเขียนโปรแกรมเชิงวัตถุ (OOP)", bloomLevel: "การสังเคราะห์และประเมินค่า" }
  ];

  for (const ch of chapters) {
    await prisma.module.upsert({
      where: { chapterNo: ch.chapterNo },
      update: {},
      create: ch
    });
  }

  const mod4 = await prisma.module.findUnique({ where: { chapterNo: 4 } });

  const encap = await prisma.concept.upsert({
    where: { code: "OOP_ENCAPSULATION" },
    update: {},
    create: { moduleId: mod4.id, code: "OOP_ENCAPSULATION", name: "การห่อหุ้มข้อมูล (Encapsulation)" }
  });

  // เพิ่มข้อสอบตัวอย่าง
  await prisma.question.createMany({
    data: [
      {
        conceptId: encap.id,
        difficulty: 2,
        questionText: "Access Modifier ใดใช้ซ่อนตัวแปรไม่ให้คลาสอื่นเข้าถึงได้โดยตรง?",
        choices: ["public", "private", "protected", "static"],
        correctAnswer: "private",
        explanation: "private จำกัดการเข้าถึงเฉพาะภายในคลาสเดียวกันเท่านั้น"
      },
      {
        conceptId: encap.id,
        difficulty: 1,
        questionText: "เมธอดที่ใช้สำหรับอ่านค่าจากตัวแปรที่เป็น private เรียกว่าอะไร?",
        choices: ["Constructor", "Getter Method", "Setter Method", "Main Method"],
        correctAnswer: "Getter Method",
        explanation: "Getter ใช้คืนค่าตัวแปรส่วนตัวออกสู่ภายนอกอย่างปลอดภัย"
      }
    ]
  });

  // เพิ่มสื่อซ่อมเสริม (Corrective Instruction)
  await prisma.correctiveMaterial.createMany({
    data: [
      {
        conceptId: encap.id,
        level: "BASIC",
        title: "ทบทวนหลักการห่อหุ้มข้อมูล (Encapsulation)",
        contentBody: "การกำหนดตัวแปรเป็น private และสร้างเมธอด public get/set เพื่อควบคุมการเข้าถึงข้อมูล",
        codeExample: "public class Student {\n  private int score;\n  public void setScore(int s) { this.score = s; }\n}"
      },
      {
        conceptId: encap.id,
        level: "INTENSIVE",
        title: "เจาะลึก Encapsulation พร้อมตัวอย่างทีละขั้นตอน",
        contentBody: "หากไม่ซ่อนตัวแปรด้วย private ภายนอกอาจกำหนดค่าติดลบได้ การใช้ Setter ช่วยตรวจสอบเงื่อนไขก่อนบันทึกค่า",
        codeExample: "public void setScore(int s) {\n  if (s >= 0 && s <= 100) this.score = s;\n}"
      }
    ]
  });

  console.log("Seed ข้อมูลลง PostgreSQL สำเร็จ!");
}

main()
  .catch((e) => console.error(e))
  .finally(() => prisma.$disconnect());