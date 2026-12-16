const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { prisma } = require("../db");
const { authenticateToken, JWT_SECRET } = require("../middleware/auth.middleware");
const { ensureInitialLearnerState } = require("../services/adaptive.service");

const router = express.Router();

const STUDENT_ROLE = "STUDENT";
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-z0-9._-]{3,100}$/;
const INVALID_LOGIN = "ชื่อผู้ใช้/อีเมลหรือรหัสผ่านไม่ถูกต้อง";

function toPublicUser(user) {
  return {
    id: user.userId,
    username: user.username,
    name: user.name,
    email: user.email,
    role: user.role.roleName,
  };
}

function signToken(user) {
  return jwt.sign({ userId: user.userId, role: user.role.roleName }, JWT_SECRET, { expiresIn: "12h" });
}

function str(value) {
  return typeof value === "string" ? value.trim() : "";
}

async function generateUniqueUsername(email) {
  const base =
    email
      .split("@")[0]
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, "")
      .slice(0, 80) || "user";
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = `${base}_${Math.floor(1000 + Math.random() * 9000)}`;
    const taken = await prisma.user.findUnique({ where: { username: candidate } });
    if (!taken) return candidate;
  }
  throw new Error("Could not generate a unique username");
}

// UC-01: Register
// Accepts the Angular payload {username, fullName, password}
// and the old API payload {firstName, lastName, email, password, confirmPassword}.
router.post("/register", async (req, res, next) => {
  const body = req.body || {};
  const password = typeof body.password === "string" ? body.password : "";
  const confirmPassword = body.confirmPassword;
  let username = str(body.username).toLowerCase();
  let email = str(body.email).toLowerCase();
  const name = str(body.fullName) || str(body.name) || `${str(body.firstName)} ${str(body.lastName)}`.trim();

  if (!password || !name || (!username && !email)) {
    return res.status(400).json({ success: false, error: "กรุณากรอกข้อมูลให้ครบทุกช่อง" });
  }
  if (password.length < 8) {
    return res.status(400).json({ success: false, error: "รหัสผ่านต้องมีความยาวอย่างน้อย 8 ตัวอักษร" });
  }
  if (confirmPassword !== undefined && password !== confirmPassword) {
    return res.status(400).json({ success: false, error: "รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน" });
  }
  if (username && !USERNAME_REGEX.test(username)) {
    return res.status(400).json({
      success: false,
      error: "ชื่อผู้ใช้ต้องยาว 3 ตัวอักษรขึ้นไป และใช้ได้เฉพาะ a-z, 0-9, จุด, ขีดล่าง หรือขีดกลาง",
    });
  }
  if (name.length > 100) {
    return res.status(400).json({ success: false, error: "ชื่อต้องยาวไม่เกิน 100 ตัวอักษร" });
  }

  if (!email) email = `${username}@codebloom.local`;
  if (!EMAIL_REGEX.test(email) || email.length > 100) {
    return res.status(400).json({ success: false, error: "รูปแบบอีเมลไม่ถูกต้อง" });
  }

  try {
    if (username) {
      const usernameTaken = await prisma.user.findUnique({ where: { username } });
      if (usernameTaken) {
        return res.status(409).json({ success: false, error: "ชื่อผู้ใช้นี้ถูกใช้งานในระบบแล้ว" });
      }
    } else {
      username = await generateUniqueUsername(email);
    }

    const emailTaken = await prisma.user.findUnique({ where: { email } });
    if (emailTaken) {
      return res.status(409).json({ success: false, error: "อีเมลนี้ถูกใช้งานในระบบแล้ว" });
    }

    const studentRole = await prisma.role.findUnique({ where: { roleName: STUDENT_ROLE } });
    if (!studentRole) {
      throw new Error(`Role ${STUDENT_ROLE} is missing from the role table`);
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { username, passwordHash, name, email, roleId: studentRole.roleId },
      include: { role: true },
    });

    await ensureInitialLearnerState(user.userId);

    res.status(201).json({
      success: true,
      message: "สมัครสมาชิกสำเร็จ",
      token: signToken(user),
      user: toPublicUser(user),
    });
  } catch (err) {
    // Unique constraint race (two registrations at the same time)
    if (err.code === "P2002") {
      return res.status(409).json({ success: false, error: "ชื่อผู้ใช้หรืออีเมลนี้ถูกใช้งานในระบบแล้ว" });
    }
    next(err);
  }
});

// UC-02: Login with {email, password} or {username, password}
router.post("/login", async (req, res, next) => {
  const body = req.body || {};
  const identifier = (str(body.email) || str(body.username) || str(body.identifier)).toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";

  if (!identifier || !password) {
    return res.status(400).json({ success: false, error: "กรุณากรอกชื่อผู้ใช้หรืออีเมล และรหัสผ่าน" });
  }

  try {
    const user = await prisma.user.findFirst({
      where: { OR: [{ email: identifier }, { username: identifier }] },
      include: { role: true },
    });

    const ok = user ? await bcrypt.compare(password, user.passwordHash) : false;
    if (!ok) {
      return res.status(401).json({ success: false, error: INVALID_LOGIN });
    }

    if (user.role.roleName === STUDENT_ROLE) {
      await ensureInitialLearnerState(user.userId);
    }

    res.json({
      success: true,
      message: "เข้าสู่ระบบสำเร็จ",
      token: signToken(user),
      user: toPublicUser(user),
    });
  } catch (err) {
    next(err);
  }
});

// UC-03: Logout (stateless JWT: the client discards the token)
router.post("/logout", authenticateToken, (req, res) => {
  res.json({ success: true, message: "ออกจากระบบเรียบร้อยแล้ว" });
});

// Current user profile
router.get("/me", authenticateToken, (req, res) => {
  res.json({ success: true, user: req.user });
});

module.exports = router;
