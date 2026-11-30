const express = require("express");
const { prisma } = require("../db");
const { authenticateToken } = require("../middleware/auth.middleware");
const {
  ensureInitialLearnerState,
  buildReviewRecommendations,
} = require("../services/adaptive.service");

const router = express.Router();
router.use(authenticateToken);

// UC-04: Learner Dashboard (Real data from PostgreSQL, explicit Empty State support)
router.get("/dashboard", async (req, res) => {
  try {
    const userId = req.user.id;
    await ensureInitialLearnerState(userId);

    const [
      lessons,
      progressList,
      testResults,
      knowledgeList,
      learningPath,
      recentAttempts,
      lessonTopics,
    ] = await Promise.all([
      prisma.lesson.findMany({
        where: { deleted_at: null, is_published: true },
        orderBy: { order_index: "asc" },
      }),
      prisma.learnerProgress.findMany({
        where: { user_id: userId },
        include: { lesson: true },
      }),
      prisma.testResult.findMany({
        where: { user_id: userId },
        include: { lesson: true },
        orderBy: { created_at: "desc" },
      }),
      prisma.learnerKnowledge.findMany({
        where: { user_id: userId },
        include: { knowledge_tag: true },
        orderBy: { knowledge_level: "asc" },
      }),
      prisma.learningPath.findUnique({
        where: { user_id: userId },
        include: {
          items: {
            include: { lesson: true },
            orderBy: { sequence_order: "asc" },
          },
        },
      }),
      prisma.answerAttempt.findMany({
        where: { user_id: userId },
        include: { lesson: true, knowledge_tag: true },
        orderBy: { created_at: "desc" },
        take: 10,
      }),
      prisma.lessonTopic.findMany({
        include: { lesson: true, knowledge_tag: true },
      }),
    ]);

    const completedLessons = progressList.filter((p) => p.status === "COMPLETED");
    const unlockedLessons = progressList.filter((p) => p.status === "UNLOCKED" || p.status === "IN_PROGRESS");
    const lockedLessons = progressList.filter((p) => p.status === "LOCKED");

    const pretestResult = testResults.find((r) => r.quiz_type === "PRETEST") || null;
    const posttestResults = testResults.filter((r) => r.quiz_type === "POSTTEST");
    const exerciseResults = testResults.filter((r) => r.quiz_type === "EXERCISE");

    const weakTopics = knowledgeList.filter((k) => k.total_attempts > 0 && k.knowledge_level < 80);
    const masteredTopics = knowledgeList.filter((k) => k.total_attempts > 0 && k.knowledge_level >= 80);
    const reviewRecommendations = buildReviewRecommendations(knowledgeList, lessonTopics);

    const overallProgressPercent =
      lessons.length > 0 ? Math.round((completedLessons.length / lessons.length) * 100) : 0;

    res.json({
      success: true,
      hasData: testResults.length > 0 || recentAttempts.length > 0,
      summary: {
        totalLessons: lessons.length,
        completedCount: completedLessons.length,
        unlockedCount: unlockedLessons.length,
        lockedCount: lockedLessons.length,
        overallProgressPercent,
      },
      scores: {
        pretest: pretestResult,
        posttests: posttestResults,
        exercises: exerciseResults,
      },
      knowledge: {
        all: knowledgeList.map((k) => ({
          knowledge_tag_id: k.knowledge_tag_id,
          tag_name: k.knowledge_tag.tag_name,
          total_attempts: k.total_attempts,
          correct_attempts: k.correct_attempts,
          knowledge_level: k.total_attempts > 0 ? k.knowledge_level : null,
          status:
            k.total_attempts === 0
              ? "NO_DATA"
              : k.knowledge_level >= 80
              ? "PASSED"
              : "NEEDS_REVIEW",
        })),
        weakTopics,
        masteredTopics,
      },
      learningPath,
      reviewRecommendations,
      recentActivities: recentAttempts.map((a) => ({
        id: a.id,
        quiz_type: a.quiz_type,
        lesson_title: a.lesson?.title || "-",
        tag_name: a.knowledge_tag?.tag_name || "-",
        is_correct: a.is_correct,
        created_at: a.created_at,
      })),
    });
  } catch (err) {
    console.error("Dashboard error:", err);
    res.status(500).json({ success: false, error: "ไม่สามารถโหลดข้อมูลแดชบอร์ดได้" });
  }
});

// UC-18: Get Learning Path
router.get("/learning-path", async (req, res) => {
  try {
    const userId = req.user.id;
    await ensureInitialLearnerState(userId);

    const path = await prisma.learningPath.findUnique({
      where: { user_id: userId },
      include: {
        items: {
          include: { lesson: true },
          orderBy: { sequence_order: "asc" },
        },
      },
    });

    const pretest = await prisma.testResult.findFirst({
      where: { user_id: userId, quiz_type: "PRETEST" },
      orderBy: { created_at: "desc" },
    });

    res.json({ success: true, learningPath: path, pretestResult: pretest });
  } catch (err) {
    res.status(500).json({ success: false, error: "ไม่สามารถโหลดเส้นทางการเรียนรู้ได้" });
  }
});

// UC-06: List Lessons with Lock/Unlock/Completed status
router.get("/lessons", async (req, res) => {
  try {
    const userId = req.user.id;
    await ensureInitialLearnerState(userId);

    const lessons = await prisma.lesson.findMany({
      where: { deleted_at: null, is_published: true },
      orderBy: { order_index: "asc" },
      include: {
        topics: {
          include: { knowledge_tag: true },
          orderBy: { order_index: "asc" },
        },
        progress: {
          where: { user_id: userId },
        },
        _count: {
          select: { contents: true, questions: true },
        },
      },
    });

    const formatted = lessons.map((l) => {
      const prog = l.progress[0];
      return {
        id: l.id,
        order_index: l.order_index,
        title: l.title,
        description: l.description,
        status: prog ? prog.status : "LOCKED",
        reading_percent: prog ? prog.reading_percent : 0,
        last_accessed: prog ? prog.last_accessed : null,
        completed_at: prog ? prog.completed_at : null,
        topics: l.topics.map((t) => ({
          id: t.id,
          title: t.title,
          knowledge_tag_id: t.knowledge_tag_id,
          tag_name: t.knowledge_tag.tag_name,
        })),
        content_count: l._count.contents,
        question_count: l._count.questions,
      };
    });

    res.json({ success: true, lessons: formatted });
  } catch (err) {
    res.status(500).json({ success: false, error: "ไม่สามารถโหลดรายการบทเรียนได้" });
  }
});

// UC-06: View Lesson Detail (Strict Backend Access Guard against Locked Lessons)
router.get("/lessons/:id", async (req, res) => {
  try {
    const userId = req.user.id;
    const lessonId = parseInt(req.params.id, 10);

    await ensureInitialLearnerState(userId);

    const progress = await prisma.learnerProgress.findUnique({
      where: { user_id_lesson_id: { user_id: userId, lesson_id: lessonId } },
    });

    if (!progress || progress.status === "LOCKED") {
      return res.status(403).json({
        success: false,
        error: "บทเรียนนี้ยังถูกล็อกอยู่ กรุณาทำแบบทดสอบก่อนเรียนหรือผ่านบทเรียนก่อนหน้าก่อน",
      });
    }

    const lesson = await prisma.lesson.findFirst({
      where: { id: lessonId, deleted_at: null },
      include: {
        contents: { orderBy: { order_index: "asc" } },
        topics: {
          include: { knowledge_tag: true },
          orderBy: { order_index: "asc" },
        },
      },
    });

    if (!lesson) {
      return res.status(404).json({ success: false, error: "ไม่พบบทเรียน" });
    }

    // Update last accessed & reading progress
    const updatedProg = await prisma.learnerProgress.update({
      where: { user_id_lesson_id: { user_id: userId, lesson_id: lessonId } },
      data: {
        last_accessed: new Date(),
        status: progress.status === "UNLOCKED" ? "IN_PROGRESS" : progress.status,
        reading_percent: Math.max(progress.reading_percent, 50),
      },
    });

    res.json({
      success: true,
      lesson,
      progress: updatedProg,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: "ไม่สามารถโหลดเนื้อหาบทเรียนได้" });
  }
});

// Mark lesson reading completed (allows learner to proceed to Exercise/Post-test)
router.post("/lessons/:id/complete-reading", async (req, res) => {
  try {
    const userId = req.user.id;
    const lessonId = parseInt(req.params.id, 10);

    const progress = await prisma.learnerProgress.findUnique({
      where: { user_id_lesson_id: { user_id: userId, lesson_id: lessonId } },
    });

    if (!progress || progress.status === "LOCKED") {
      return res.status(403).json({ success: false, error: "ไม่มีสิทธิ์เข้าถึงบทเรียนที่ถูกล็อก" });
    }

    const updated = await prisma.learnerProgress.update({
      where: { user_id_lesson_id: { user_id: userId, lesson_id: lessonId } },
      data: {
        reading_percent: 100,
        last_accessed: new Date(),
      },
    });

    res.json({ success: true, progress: updated });
  } catch (err) {
    res.status(500).json({ success: false, error: "ไม่สามารถบันทึกความคืบหน้าการอ่านได้" });
  }
});

// UC-15 & UC-16: Knowledge Level & Review Recommendation
router.get("/knowledge", async (req, res) => {
  try {
    const userId = req.user.id;
    const allTags = await prisma.knowledgeTag.findMany({ orderBy: { id: "asc" } });
    const learnerRecords = await prisma.learnerKnowledge.findMany({
      where: { user_id: userId },
      include: { knowledge_tag: true },
    });
    const lessonTopics = await prisma.lessonTopic.findMany({
      include: { lesson: true, knowledge_tag: true },
    });

    const knowledgeSummary = allTags.map((tag) => {
      const rec = learnerRecords.find((r) => r.knowledge_tag_id === tag.id);
      const hasData = rec && rec.total_attempts > 0;
      return {
        knowledge_tag_id: tag.id,
        tag_name: tag.tag_name,
        description: tag.description,
        total_attempts: rec ? rec.total_attempts : 0,
        correct_attempts: rec ? rec.correct_attempts : 0,
        knowledge_level: hasData ? rec.knowledge_level : null,
        status: !hasData
          ? "ยังไม่มีข้อมูล"
          : rec.knowledge_level >= 80
          ? "ผ่านเกณฑ์ (Mastered)"
          : rec.knowledge_level >= 50
          ? "ปานกลาง (ควรทบทวนเพิ่มเติม)"
          : "ต่ำกว่าเกณฑ์ (ต้องทบทวนเร่งด่วน)",
      };
    });

    const recommendations = buildReviewRecommendations(learnerRecords, lessonTopics);

    res.json({
      success: true,
      knowledge: knowledgeSummary,
      recommendations,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: "ไม่สามารถวิเคราะห์ระดับความรู้ได้" });
  }
});

module.exports = router;
