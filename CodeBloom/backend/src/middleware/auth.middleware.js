const jwt = require("jsonwebtoken");
const { prisma } = require("../db");

const JWT_SECRET = process.env.JWT_SECRET || "codebloom_dev_secret_key_2026";

async function authenticateToken(req, res, next) {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (!token) {
    return res.status(401).json({ success: false, error: "Unauthorized: Missing access token" });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      include: { role: true },
    });

    if (!user || user.deleted_at) {
      return res.status(401).json({ success: false, error: "Unauthorized: User account invalid or inactive" });
    }

    req.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      username: user.username,
      role: user.role ? user.role.name : "LEARNER",
    };
    next();
  } catch (err) {
    return res.status(401).json({ success: false, error: "Unauthorized: Invalid or expired token" });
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
