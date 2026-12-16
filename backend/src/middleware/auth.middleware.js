const jwt = require("jsonwebtoken");
const { prisma } = require("../db");

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is not set. Add it to backend/.env");
}

async function authenticateToken(req, res, next) {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    return res.status(401).json({ success: false, error: "Unauthorized: Missing access token" });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      return res.status(401).json({
        success: false,
        code: "TOKEN_EXPIRED",
        error: "Unauthorized: Token expired",
        message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่",
      });
    }
    return res.status(401).json({
      success: false,
      code: "TOKEN_INVALID",
      error: "Unauthorized: Invalid token",
      message: "เซสชันไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่",
    });
  }

  try {
    const userId = Number(decoded.userId);
    if (!Number.isInteger(userId)) {
      return res.status(401).json({
        success: false,
        code: "TOKEN_INVALID",
        error: "Unauthorized: Invalid token",
        message: "เซสชันไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่",
      });
    }

    const user = await prisma.user.findUnique({
      where: { userId },
      include: { role: true },
    });

    if (!user) {
      return res.status(401).json({ success: false, error: "Unauthorized: User account invalid or inactive" });
    }

    req.user = {
      id: user.userId,
      username: user.username,
      name: user.name,
      email: user.email,
      role: user.role.roleName,
    };
    next();
  } catch (err) {
    next(err);
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ success: false, error: "Forbidden: Insufficient permissions" });
    }
    next();
  };
}

module.exports = { authenticateToken, requireRole, JWT_SECRET };
