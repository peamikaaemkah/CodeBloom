const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const prisma = require("../config/prisma");
const User = require("../models/User");
const Student = require("../models/Student");
const Admin = require("../models/Admin");

class AuthService {
  async register({ username, password, fullName, role = "STUDENT" }) {
    const exists = await prisma.user.findUnique({ where: { username } });
    if (exists) throw new Error("ชื่อผู้ใช้นี้มีในระบบแล้ว");

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { username, password: hashedPassword, fullName, role }
    });
    return new User(user).getProfile();
  }

  async login(username, password) {
    const record = await prisma.user.findUnique({ where: { username } });
    if (!record) throw new Error("ไม่พบชื่อผู้ใช้งาน");

    const valid = await bcrypt.compare(password, record.password);
    if (!valid) throw new Error("รหัสผ่านไม่ถูกต้อง");

    const userObj = record.role === "ADMIN" ? new Admin(record) : new Student(record);
    const token = jwt.sign(
      { id: userObj.id, username: userObj.username, role: userObj.role },
      process.env.JWT_SECRET,
      { expiresIn: "1d" }
    );
    return { token, user: userObj.getProfile() };
  }
}
module.exports = new AuthService();