const jwt = require("jsonwebtoken");

const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ success: false, message: "กรุณาเข้าสู่ระบบ" });
  }
  try {
    req.user = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(403).json({ success: false, message: "Token ไม่ถูกต้องหรือหมดอายุ" });
  }
};

const requireAdmin = (req, res, next) => {
  if (req.user.role !== "ADMIN") {
    return res.status(403).json({ success: false, message: "สงวนสิทธิ์เฉพาะผู้ดูแลระบบ (Admin)" });
  }
  next();
};

module.exports = { verifyToken, requireAdmin };