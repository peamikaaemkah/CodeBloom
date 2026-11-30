const express = require("express");
const { prisma } = require("../db");
const { authenticateToken, requireRole } = require("../middleware/auth.middleware");

const router = express.Router();
router.use(authenticateToken, requireRole("ADMIN"));

// Admin Dashboard Overview (Real DB statistics only)
router.get("/overview", async (req, res) => {
  try {
    const [lessonCount, questionCount, tagCount, learnerCount, attemptCount] = await Promise.all([
      prisma.lesson.count({ where: { deleted_at: null } }),
      prisma.question.count({ where: { deleted_at: null } }),
      prisma.knowledgeTag.count(),
      prisma.user.count({ where: { deleted_at: null, role: { name: "LEARNER" } } }),
      prisma.answerAttempt.count(),
    ]);

    res.json({
      success: true,
      stats: {
        lessons: lessonCount,
        questions: questionCount,
        tags: tagCount,
        learners: learnerCount,
        totalAttempts: attemptCount,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: "ไม่สามารถโหลดข้อมูลผู้ดูแลระบบได้" });
  }
});

// ==========================================
// UC-21: LESSON MANAGEMENT
// ==========================================
router.get("/lessons", async (req, res) => {
  try {
    const lessons = await prisma.lesson.findMany({
      where: { deleted_at: null },
      orderBy: { order_index: "asc" },
      include: {
        contents: { orderBy: { order_index: "asc" } },
        topics: { include: { knowledge_tag: true }, orderBy: { order_index: "asc" } },
        _count: { select: { questions: true } },
      },
    });
    res.json({ success: true, lessons });
  } catch (err) {
    res.status(500).json({ success: false, error: "ไม่สามารถโหลดข้อมูลบทเรียนได้" });
  }
});

router.post("/lessons", async (req, res) => {
  try {
    const { order_index, title, description, is_published, tagIds, contents } = req.body;
    if (!title || !description || !order_index) {
      return res.status(400).json({ success: false, error: "กรุณากรอกลำดับบท ชื่อบทเรียน และคำอธิบาย" });
    }

    const lesson = await prisma.lesson.create({
      data: {
        order_index: Number(order_index),
        title: title.trim(),
        description: description.trim(),
        is_published: is_published !== undefined ? Boolean(is_published) : true,
        contents: Array.isArray(contents)
          ? {
              create: contents.map((c, idx) => ({
                order_index: idx + 1,
                title: c.title,
                content_type: c.content_type || "TEXT",
                body: c.body,
                code_snippet: c.code_snippet || null,
                image_url: c.image_url || null,
              })),
            }
          : undefined,
        topics: Array.isArray(tagIds)
          ? {
              create: tagIds.map((tid, idx) => ({
                knowledge_tag_id: Number(tid),
                title: `หัวข้อย่อยที่ ${idx + 1}`,
                order_index: idx + 1,
              })),
            }
          : undefined,
      },
    });

    res.status(201).json({ success: true, lesson });
  } catch (err) {
    console.error("Create lesson error:", err);
    res.status(400).json({ success: false, error: "ไม่สามารถสร้างบทเรียนได้ (ตรวจสอบลำดับบทซ้ำ)" });
  }
});

router.put("/lessons/:id", async (req, res) => {
  try {
    const lessonId = Number(req.params.id);
    const { order_index, title, description, is_published, tagIds, contents } = req.body;

    if (!title || !description) {
      return res.status(400).json({ success: false, error: "กรุณากรอกชื่อบทเรียนและคำอธิบาย" });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const lesson = await tx.lesson.update({
        where: { id: lessonId },
        data: {
          order_index: order_index ? Number(order_index) : undefined,
          title: title.trim(),
          description: description.trim(),
          is_published: is_published !== undefined ? Boolean(is_published) : undefined,
        },
      });

      if (Array.isArray(contents)) {
        await tx.lessonContent.deleteMany({ where: { lesson_id: lessonId } });
        for (let i = 0; i < contents.length; i++) {
          const c = contents[i];
          await tx.lessonContent.create({
            data: {
              lesson_id: lessonId,
              order_index: i + 1,
              title: c.title,
              content_type: c.content_type || "TEXT",
              body: c.body,
              code_snippet: c.code_snippet || null,
              image_url: c.image_url || null,
            },
          });
        }
      }

      if (Array.isArray(tagIds)) {
        await tx.lessonTopic.deleteMany({ where: { lesson_id: lessonId } });
        for (let i = 0; i < tagIds.length; i++) {
          await tx.lessonTopic.create({
            data: {
              lesson_id: lessonId,
              knowledge_tag_id: Number(tagIds[i]),
              title: `หัวข้อย่อยที่ ${i + 1}`,
              order_index: i + 1,
            },
          });
        }
      }

      return lesson;
    });

    res.json({ success: true, lesson: updated });
  } catch (err) {
    console.error("Update lesson error:", err);
    res.status(400).json({ success: false, error: "ไม่สามารถแก้ไขบทเรียนได้" });
  }
});

router.delete("/lessons/:id", async (req, res) => {
  try {
    const lessonId = Number(req.params.id);
    const attemptCount = await prisma.answerAttempt.count({ where: { lesson_id: lessonId } });

    if (attemptCount > 0) {
      // Soft delete to protect historical learner records
      await prisma.lesson.update({
        where: { id: lessonId },
        data: { deleted_at: new Date(), is_published: false },
      });
      return res.json({
        success: true,
        softDeleted: true,
        message: "ปิดการใช้งานบทเรียนแบบ Soft Delete เพื่อรักษาประวัติการเรียนของผู้เรียน",
      });
    }

    await prisma.lesson.delete({ where: { id: lessonId } });
    res.json({ success: true, message: "ลบบทเรียนเรียบร้อยแล้ว" });
  } catch (err) {
    res.status(400).json({ success: false, error: "ไม่สามารถลบบทเรียนได้" });
  }
});

// ==========================================
// KNOWLEDGE TAGS MANAGEMENT
// ==========================================
router.get("/tags", async (req, res) => {
  try {
    const tags = await prisma.knowledgeTag.findMany({ orderBy: { id: "asc" } });
    res.json({ success: true, tags });
  } catch (err) {
    res.status(500).json({ success: false, error: "ไม่สามารถโหลด Knowledge Tags ได้" });
  }
});

router.post("/tags", async (req, res) => {
  try {
    const { tag_name, description } = req.body;
    if (!tag_name) {
      return res.status(400).json({ success: false, error: "กรุณาระบุชื่อ Knowledge Tag" });
    }
    const tag = await prisma.knowledgeTag.create({
      data: { tag_name: tag_name.trim(), description: description?.trim() || null },
    });
    res.status(201).json({ success: true, tag });
  } catch (err) {
    res.status(400).json({ success: false, error: "Knowledge Tag นี้มีอยู่แล้ว" });
  }
});

router.delete("/tags/:id", async (req, res) => {
  try {
    const tagId = Number(req.params.id);
    const usedInAttempts = await prisma.answerAttempt.count({ where: { knowledge_tag_id: tagId } });
    if (usedInAttempts > 0) {
      return res.status(400).json({
        success: false,
        error: "ไม่สามารถลบ Knowledge Tag ที่มีประวัติการตอบคำถามของผู้เรียนผูกอยู่ได้",
      });
    }
    await prisma.knowledgeTag.delete({ where: { id: tagId } });
    res.json({ success: true, message: "ลบ Knowledge Tag เรียบร้อยแล้ว" });
  } catch (err) {
    res.status(400).json({ success: false, error: "ไม่สามารถลบ Knowledge Tag ได้" });
  }
});

// ==========================================
// UC-20: QUESTION MANAGEMENT
// ==========================================
router.get("/questions", async (req, res) => {
  try {
    const { lessonId, tagId, difficulty, search } = req.query;
    const questions = await prisma.question.findMany({
      where: {
        deleted_at: null,
        ...(lessonId ? { lesson_id: Number(lessonId) } : {}),
        ...(difficulty ? { difficulty: String(difficulty) } : {}),
        ...(search ? { question_text: { contains: String(search), mode: "insensitive" } } : {}),
        ...(tagId ? { tag_relations: { some: { knowledge_tag_id: Number(tagId) } } } : {}),
      },
      orderBy: { id: "desc" },
      include: {
        lesson: true,
        options: { orderBy: { option_key: "asc" } },
        tag_relations: { include: { knowledge_tag: true } },
      },
    });
    res.json({ success: true, questions });
  } catch (err) {
    res.status(500).json({ success: false, error: "ไม่สามารถโหลดรายการคำถามได้" });
  }
});

router.post("/questions", async (req, res) => {
  try {
    const {
      lesson_id,
      question_text,
      code_snippet,
      question_type,
      difficulty,
      quiz_scope,
      explanation,
      options,
      tagIds,
    } = req.body;

    if (!lesson_id || !question_text || !explanation || !Array.isArray(options) || options.length < 2) {
      return res.status(400).json({ success: false, error: "กรุณากรอกโจทย์ ตัวเลือก คำอธิบายเฉลย และบทเรียนให้ครบ" });
    }

    const hasCorrect = options.some((o) => o.is_correct);
    if (!hasCorrect) {
      return res.status(400).json({ success: false, error: "กรุณาระบุตัวเลือกที่ถูกต้องอย่างน้อย 1 ข้อ" });
    }

    const question = await prisma.question.create({
      data: {
        lesson_id: Number(lesson_id),
        question_text: question_text.trim(),
        code_snippet: code_snippet || null,
        question_type: question_type || "MULTIPLE_CHOICE",
        difficulty: difficulty || "MEDIUM",
        quiz_scope: quiz_scope || "ALL",
        explanation: explanation.trim(),
        options: {
          create: options.map((o) => ({
            option_key: o.option_key,
            option_text: o.option_text.trim(),
            is_correct: Boolean(o.is_correct),
          })),
        },
        tag_relations: Array.isArray(tagIds)
          ? {
              create: tagIds.map((tid) => ({ knowledge_tag_id: Number(tid) })),
            }
          : undefined,
      },
      include: { options: true, tag_relations: { include: { knowledge_tag: true } } },
    });

    res.status(201).json({ success: true, question });
  } catch (err) {
    console.error("Create question error:", err);
    res.status(400).json({ success: false, error: "ไม่สามารถเพิ่มคำถามได้" });
  }
});

router.put("/questions/:id", async (req, res) => {
  try {
    const questionId = Number(req.params.id);
    const {
      lesson_id,
      question_text,
      code_snippet,
      question_type,
      difficulty,
      quiz_scope,
      explanation,
      options,
      tagIds,
    } = req.body;

    const updated = await prisma.$transaction(async (tx) => {
      const q = await tx.question.update({
        where: { id: questionId },
        data: {
          lesson_id: lesson_id ? Number(lesson_id) : undefined,
          question_text: question_text?.trim(),
          code_snippet: code_snippet !== undefined ? code_snippet : undefined,
          question_type: question_type || undefined,
          difficulty: difficulty || undefined,
          quiz_scope: quiz_scope || undefined,
          explanation: explanation?.trim(),
        },
      });

      if (Array.isArray(options) && options.length >= 2) {
        await tx.questionOption.deleteMany({ where: { question_id: questionId } });
        for (const o of options) {
          await tx.questionOption.create({
            data: {
              question_id: questionId,
              option_key: o.option_key,
              option_text: o.option_text.trim(),
              is_correct: Boolean(o.is_correct),
            },
          });
        }
      }

      if (Array.isArray(tagIds)) {
        await tx.questionTagRelation.deleteMany({ where: { question_id: questionId } });
        for (const tid of tagIds) {
          await tx.questionTagRelation.create({
            data: {
              question_id: questionId,
              knowledge_tag_id: Number(tid),
            },
          });
        }
      }

      return q;
    });

    res.json({ success: true, question: updated });
  } catch (err) {
    res.status(400).json({ success: false, error: "ไม่สามารถแก้ไขคำถามได้" });
  }
});

router.delete("/questions/:id", async (req, res) => {
  try {
    const questionId = Number(req.params.id);
    const attemptCount = await prisma.answerAttempt.count({ where: { question_id: questionId } });

    if (attemptCount > 0) {
      await prisma.question.update({
        where: { id: questionId },
        data: { deleted_at: new Date(), is_active: false },
      });
      return res.json({
        success: true,
        softDeleted: true,
        message: "ปิดการใช้งานคำถามแบบ Soft Delete เพื่อรักษาประวัติการทำข้อสอบของผู้เรียน",
      });
    }

    await prisma.question.delete({ where: { id: questionId } });
    res.json({ success: true, message: "ลบคำถามเรียบร้อยแล้ว" });
  } catch (err) {
    res.status(400).json({ success: false, error: "ไม่สามารถลบคำถามได้" });
  }
});

module.exports = router;
