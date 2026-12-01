const express = require("express");
const router = express.Router();
const prisma = require("../config/prisma");
const { verifyToken, requireAdmin } = require("../middlewares/authMiddleware");

router.use(verifyToken, requireAdmin);

// Admin Overview + Students + Tag Stats (from real PostgreSQL Prisma tables)
router.get("/overview", async (req, res) => {
  try {
    const [students, modules, concepts, questions, progressList] = await Promise.all([
      prisma.user.findMany({
        where: { role: { not: "ADMIN" } },
        include: { progress: true },
        orderBy: { id: "asc" },
      }),
      prisma.module.findMany({
        include: { concepts: { include: { questions: true } } },
        orderBy: { chapterNo: "asc" },
      }),
      prisma.concept.findMany({
        include: { module: true, questions: true },
        orderBy: { id: "asc" },
      }),
      prisma.question.findMany({ include: { concept: true } }),
      prisma.learningProgress.findMany(),
    ]);

    const totalModules = modules.length || 4;
    const totalAttempts = progressList.reduce((sum, p) => sum + (p.attemptCount || 0), 0);
    const activeLearners = new Set(progressList.map((p) => p.userId)).size;

    const scoredProgress = progressList.filter((p) => p.activityAvg > 0 || p.postScore > 0);
    const avgAccuracy =
      scoredProgress.length > 0
        ? Math.round(
            scoredProgress.reduce((sum, p) => sum + Math.max(p.postScore || 0, p.activityAvg || 0), 0) /
              scoredProgress.length
          )
        : 0;

    const studentRows = students.map((u) => {
      const masteredCount = u.progress.filter((p) => p.isMastered).length;
      const pct = totalModules > 0 ? Math.round((masteredCount / totalModules) * 100) : 0;
      const attempts = u.progress.reduce((s, p) => s + (p.attemptCount || 0), 0);
      const hasPretest = u.progress.length > 0;
      return {
        id: u.id,
        name: u.fullName || u.username,
        username: u.username,
        hasPretest,
        progressPct: pct,
        attempts,
      };
    });

    const tagStats = concepts.map((c) => {
      const modProgress = progressList.filter((p) => p.moduleId === c.moduleId);
      const avg =
        modProgress.length > 0
          ? Math.round(
              modProgress.reduce((s, p) => s + Math.max(p.postScore || 0, p.activityAvg || 0), 0) /
                modProgress.length
            )
          : 0;
      return {
        id: c.id,
        tag_name: c.name,
        questionCount: c.questions.length,
        attempts: modProgress.reduce((s, p) => s + (p.attemptCount || 0), 0),
        accuracy: avg,
      };
    });

    res.json({
      success: true,
      stats: {
        learners: students.length,
        activeLearners,
        lessons: modules.length,
        questions: questions.length,
        tags: concepts.length,
        avgAccuracy,
        totalAttempts,
      },
      students: studentRows,
      tagStats,
    });
  } catch (err) {
    console.error("Admin overview error:", err);
    res.status(500).json({ success: false, error: "ไม่สามารถโหลดข้อมูลผู้ดูแลระบบได้" });
  }
});

// Lessons (Modules)
router.get("/lessons", async (req, res) => {
  try {
    const modules = await prisma.module.findMany({
      include: {
        concepts: { include: { _count: { select: { questions: true } } } },
      },
      orderBy: { chapterNo: "asc" },
    });

    const lessons = modules.map((m) => ({
      id: m.id,
      order_index: m.chapterNo,
      title: m.title,
      description: m.bloomLevel,
      is_published: true,
      questionCount: m.concepts.reduce((sum, c) => sum + (c._count?.questions || 0), 0),
    }));

    res.json({ success: true, lessons });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/lessons", async (req, res) => {
  try {
    const { order_index, title, description } = req.body;
    if (!title || !order_index) {
      return res.status(400).json({ success: false, error: "กรุณากรอกลำดับบทและชื่อบทเรียน" });
    }
    const created = await prisma.module.create({
      data: {
        chapterNo: Number(order_index),
        title: title.trim(),
        bloomLevel: (description || "ความรู้และความเข้าใจ").trim(),
      },
    });
    res.status(201).json({ success: true, lesson: created });
  } catch (err) {
    res.status(400).json({ success: false, error: "ไม่สามารถสร้างบทเรียนได้ (ลำดับบทอาจซ้ำ)" });
  }
});

router.put("/lessons/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { order_index, title, description } = req.body;
    const updated = await prisma.module.update({
      where: { id },
      data: {
        chapterNo: order_index !== undefined ? Number(order_index) : undefined,
        title: title ? title.trim() : undefined,
        bloomLevel: description ? description.trim() : undefined,
      },
    });
    res.json({ success: true, lesson: updated });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.delete("/lessons/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    await prisma.module.delete({ where: { id } });
    res.json({ success: true, message: "ลบบทเรียนเรียบร้อยแล้ว" });
  } catch (err) {
    res.status(400).json({ success: false, error: "ไม่สามารถลบบทเรียนที่มีข้อมูลเชื่อมโยงอยู่ได้" });
  }
});

// Tags (Concepts)
router.get("/tags", async (req, res) => {
  try {
    const concepts = await prisma.concept.findMany({
      include: { module: true, _count: { select: { questions: true } } },
      orderBy: { id: "asc" },
    });
    const tags = concepts.map((c) => ({
      id: c.id,
      tag_name: c.name,
      code: c.code,
      moduleId: c.moduleId,
      moduleTitle: c.module?.title || "",
      questionCount: c._count?.questions || 0,
    }));
    res.json({ success: true, tags });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/tags", async (req, res) => {
  try {
    const { tag_name, moduleId } = req.body;
    if (!tag_name) return res.status(400).json({ success: false, error: "กรุณาระบุชื่อหัวข้อ" });
    const firstMod = moduleId ? { id: Number(moduleId) } : await prisma.module.findFirst({ orderBy: { chapterNo: "asc" } });
    if (!firstMod) return res.status(400).json({ success: false, error: "ไม่พบบทเรียนในระบบ" });

    const created = await prisma.concept.create({
      data: {
        moduleId: firstMod.id,
        code: `TAG_${Date.now()}`,
        name: tag_name.trim(),
      },
    });
    res.status(201).json({ success: true, tag: created });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.delete("/tags/:id", async (req, res) => {
  try {
    await prisma.concept.delete({ where: { id: Number(req.params.id) } });
    res.json({ success: true, message: "ลบ Knowledge Tag เรียบร้อยแล้ว" });
  } catch (err) {
    res.status(400).json({ success: false, error: "ไม่สามารถลบหัวข้อที่มีคำถามใช้งานอยู่ได้" });
  }
});

// Questions
router.get("/questions", async (req, res) => {
  try {
    const { search, lessonId, difficulty } = req.query;
    const raw = await prisma.question.findMany({
      include: { concept: { include: { module: true } } },
      orderBy: { id: "asc" },
    });

    const diffLabel = (d) => (d === 1 ? "EASY" : d === 2 ? "MEDIUM" : "HARD");
    let questions = raw.map((q) => ({
      id: q.id,
      lesson_id: q.concept?.moduleId,
      chapterNo: q.concept?.module?.chapterNo || 1,
      tag_id: q.conceptId,
      tag_name: q.concept?.name || "",
      difficulty: diffLabel(q.difficulty),
      question_text: q.questionText,
      choices: q.choices,
      correctAnswer: q.correctAnswer,
      explanation: q.explanation,
    }));

    if (search) {
      const s = String(search).toLowerCase();
      questions = questions.filter((q) => q.question_text.toLowerCase().includes(s));
    }
    if (lessonId) {
      questions = questions.filter((q) => q.lesson_id === Number(lessonId));
    }
    if (difficulty) {
      questions = questions.filter((q) => q.difficulty === String(difficulty).toUpperCase());
    }

    res.json({ success: true, questions });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/questions", async (req, res) => {
  try {
    const { tagId, difficulty, question_text, choices, correctAnswer, explanation } = req.body;
    if (!question_text || !Array.isArray(choices) || choices.length < 2) {
      return res.status(400).json({ success: false, error: "กรุณากรอกคำถามและตัวเลือกอย่างน้อย 2 ข้อ" });
    }
    const diffNum = difficulty === "EASY" ? 1 : difficulty === "HARD" ? 3 : 2;
    const conceptId = tagId
      ? Number(tagId)
      : (await prisma.concept.findFirst({ orderBy: { id: "asc" } }))?.id;
    if (!conceptId) return res.status(400).json({ success: false, error: "ไม่พบ Concept/Tag" });

    const created = await prisma.question.create({
      data: {
        conceptId,
        difficulty: diffNum,
        questionText: question_text.trim(),
        choices,
        correctAnswer: correctAnswer || choices[0],
        explanation: (explanation || "เฉลยตามหลักการ OOP").trim(),
      },
    });
    res.status(201).json({ success: true, question: created });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

router.delete("/questions/:id", async (req, res) => {
  try {
    await prisma.question.delete({ where: { id: Number(req.params.id) } });
    res.json({ success: true, message: "ลบคำถามเรียบร้อยแล้ว" });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

module.exports = router;
