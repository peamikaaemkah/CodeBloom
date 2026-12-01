const express = require("express");
const router = express.Router();
const authController = require("../controllers/authController");
const lessonController = require("../controllers/lessonController");
const quizController = require("../controllers/quizController");
const { verifyToken, requireAdmin } = require("../middlewares/authMiddleware");
const learnerCompatRoutes = require("./learnerCompat.routes");
const adminCompatRoutes = require("./adminCompat.routes");

// Public
router.post("/auth/register", authController.register);
router.post("/auth/login", authController.login);

// Learner & Quiz Compatibility Routes (mapped to Prisma schema)
router.use(learnerCompatRoutes);
router.use("/admin", adminCompatRoutes);

// Student & Admin
router.get("/modules", verifyToken, lessonController.getAllModulesWithProgress);
router.get("/modules/:id/questions", verifyToken, quizController.getAdaptiveQuestions);
router.post("/quiz/submit", verifyToken, quizController.submitQuiz);

// Admin Only
router.post("/admin/questions", verifyToken, requireAdmin, quizController.createQuestion);
router.post("/admin/corrective", verifyToken, requireAdmin, lessonController.createCorrectiveMaterial);
router.get("/admin/analytics/e1-e2/:moduleId", verifyToken, requireAdmin, quizController.getE1E2Report);

module.exports = router;