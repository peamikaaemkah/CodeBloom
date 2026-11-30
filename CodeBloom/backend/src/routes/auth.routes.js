const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { prisma } = require("../db");
const { authenticateToken, JWT_SECRET } = require("../middleware/auth.middleware");
const { ensureInitialLearnerState } = require("../services/adaptive.service");

const router = express.Router();

// UC-01: Register
router.post("/register", async (req, res) => {
  const { firstName, lastName, email, password, confirmPassword } = req.body;

  if (!firstName || !lastName || !email || !password) {
    return res.status(400).json({ success: false, error: "กรุณากรอกข้อมูลให้ครบทุกช่อง" });
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return res.status(400).json({ success: false, error: "รูปแบบอีเมลไม่ถูกต้อง" });
  }

  if (password.length < 8) {
    return res.status(400).json({ success: false, error: "รหัสผ่านต้องมีความยาวอย่างน้อย 8 ตัวอักษร" });
  }

  if (confirmPassword !== undefined && password !== confirmPassword) {
    return res.status(400).json({ success: false, error: "รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน" });
  }

  try {
    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingUser) {
      return res.status(400).json({ success: false, error: "อีเมลนี้ถูกใช้งานในระบบแล้ว" });
    }

    const learnerRole = await prisma.role.upsert({
      where: { name: "LEARNER" },
      update: {},
      create: { name: "LEARNER", description: "ผู้เรียน" },
    });

    const salt = await bcrypt.genSalt(10);
    const password_hash = await bcrypt.hash(password, salt);
    const username = normalizedEmail.split("@")[0] + "_" + Math.floor(100 + Math.random() * 900);
    const name = `${firstName.trim()} ${lastName.trim()}`.trim();

    const user = await prisma.user.create({
      data: {
        username,
        password_hash,
        name,
        email: normalizedEmail,
        role_id: learnerRole.id,
      },
      include: { role: true },
    });

    await ensureInitialLearnerState(user.id);

    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role.name },
      JWT_SECRET,
      { expiresIn: "12h" }
    );

    res.status(201).json({
      success: true,
      message: "สมัครสมาชิกสำเร็จ",
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        username: user.username,
        role: user.role.name,
      },
    });
  } catch (err) {
    console.error("Registration error:", err);
    res.status(500).json({ success: false, error: "เกิดข้อผิดพลาดในการสมัครสมาชิก" });
  }
});

// UC-02: Login
router.post("/login", async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ success: false, error: "กรุณากรอกอีเมลและรหัสผ่าน" });
  }

  try {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: { role: true },
    });

    if (!user || user.deleted_at) {
      return res.status(401).json({ success: false, error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({ success: false, error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" });
    }

    const roleName = user.role ? user.role.name : "LEARNER";
    if (roleName === "LEARNER") {
      await ensureInitialLearnerState(user.id);
    }

    const token = jwt.sign(
      { userId: user.id, email: user.email, role: roleName },
      JWT_SECRET,
      { expiresIn: "12h" }
    );

    res.json({
      success: true,
      message: "เข้าสู่ระบบสำเร็จ",
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        username: user.username,
        role: roleName,
      },
    });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ success: false, error: "เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล" });
  }
});

// UC-03: Logout
router.post("/logout", authenticateToken, (req, res) => {
  res.json({ success: true, message: "ออกจากระบบเรียบร้อยแล้ว" });
});

// Current User Profile
router.get("/me", authenticateToken, async (req, res) => {
  res.json({ success: true, user: req.user });
});

module.exports = router;
