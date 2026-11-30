const express = require("express");
const { prisma } = require("../db");
const { authenticateToken } = require("../middleware/auth.middleware");
const {
  updateLearnerKnowledgeFromAttempt,
  applyPretestLearningPath,
  evaluatePosttestPassRules,
  buildReviewRecommendations,
} = require("../services/adaptive.service");
const { generateLearningRecommendation } = require("../services/ai.service");

const router = express.Router();
router.use(authenticateToken);

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Sanitize question payload so Answer Key (is_correct) & explanation are NEVER leaked before submission
function formatQuestionForClient(sq) {
  const q = sq.question;
  return {
    session_question_id: sq.id,
    order_index: sq.order_index,
    question_id: q.id,
    lesson_id: q.lesson_id,
    lesson_title: q.lesson?.title || "",
    question_text: q.question_text,
    code_snippet: q.code_snippet,
    question_type: q.question_type,
    difficulty: q.difficulty,
    tags: (q.tag_relations || []).map((tr) => ({
      id: tr.knowledge_tag.id,
      name: tr.knowledge_tag.tag_name,
    })),
    options: (q.options || []).map((o) => ({
      option_key: o.option_key,
      option_text: o.option_text,
    })),
    selected_option: sq.selected_option,
    is_answered: sq.selected_option !== null,
  };
}

// ==========================================
// UC-05: PRE-TEST (40 Questions: 4 Chapters x 10 Questions)
// ==========================================
router.post("/pretest/start", async (req, res) => {
  try {
    const userId = req.user.id;
    const lessons = await prisma.lesson.findMany({
      where: { deleted_at: null, is_published: true },
      orderBy: { order_index: "asc" },
    });

    let selectedQuestions = [];
    for (const lesson of lessons) {
      const qs = await prisma.question.findMany({
        where: {
          lesson_id: lesson.id,
          deleted_at: null,
          is_active: true,
          quiz_scope: { in: ["PRETEST", "ALL"] },
        },
        orderBy: { id: "asc" },
        take: 10,
      });
      selectedQuestions.push(...qs);
    }

    if (selectedQuestions.length === 0) {
      return res.status(400).json({ success: false, error: "ยังไม่มีข้อสอบ Pre-test ในคลังข้อสอบ" });
    }

    const prevCount = await prisma.quizSession.count({
      where: { user_id: userId, quiz_type: "PRETEST" },
    });

    const session = await prisma.quizSession.create({
      data: {
        user_id: userId,
        quiz_type: "PRETEST",
        attempt_number: prevCount + 1,
        session_questions: {
          create: selectedQuestions.map((q, idx) => ({
            question_id: q.id,
            order_index: idx + 1,
          })),
        },
      },
      include: {
        session_questions: {
          orderBy: { order_index: "asc" },
          include: {
            question: {
              include: {
                lesson: true,
                options: { orderBy: { option_key: "asc" } },
                tag_relations: { include: { knowledge_tag: true } },
              },
            },
          },
        },
      },
    });

    res.json({
      success: true,
      session_id: session.id,
      quiz_type: "PRETEST",
      total_questions: session.session_questions.length,
      questions: session.session_questions.map(formatQuestionForClient),
    });
  } catch (err) {
    console.error("Pretest start error:", err);
    res.status(500).json({ success: false, error: "ไม่สามารถเริ่มแบบทดสอบก่อนเรียนได้" });
  }
});

// ==========================================
// UC-07: EXERCISE (Randomized by Lesson / Knowledge Tag)
// ==========================================
router.post("/exercise/start", async (req, res) => {
  try {
    const userId = req.user.id;
    const { lessonId, tagId } = req.body;

    if (!lessonId) {
      return res.status(400).json({ success: false, error: "กรุณาระบุบทเรียนสำหรับทำแบบฝึกหัด" });
    }

    const prog = await prisma.learnerProgress.findUnique({
      where: { user_id_lesson_id: { user_id: userId, lesson_id: Number(lessonId) } },
    });

    if (!prog || prog.status === "LOCKED") {
      return res.status(403).json({ success: false, error: "บทเรียนนี้ยังถูกล็อกอยู่" });
    }

    const whereClause = {
      lesson_id: Number(lessonId),
      deleted_at: null,
      is_active: true,
      quiz_scope: { in: ["EXERCISE", "ALL"] },
      ...(tagId
        ? { tag_relations: { some: { knowledge_tag_id: Number(tagId) } } }
        : {}),
    };

    const poolQuestions = await prisma.question.findMany({ where: whereClause });
    if (poolQuestions.length === 0) {
      return res.status(400).json({ success: false, error: "ยังไม่มีแบบฝึกหัดในบทเรียนนี้" });
    }

    const randomized = shuffleArray(poolQuestions).slice(0, 10);
    const prevCount = await prisma.quizSession.count({
      where: { user_id: userId, quiz_type: "EXERCISE", lesson_id: Number(lessonId) },
    });

    const session = await prisma.quizSession.create({
      data: {
        user_id: userId,
        lesson_id: Number(lessonId),
        quiz_type: "EXERCISE",
        attempt_number: prevCount + 1,
        session_questions: {
          create: randomized.map((q, idx) => ({
            question_id: q.id,
            order_index: idx + 1,
          })),
        },
      },
      include: {
        session_questions: {
          orderBy: { order_index: "asc" },
          include: {
            question: {
              include: {
                lesson: true,
                options: { orderBy: { option_key: "asc" } },
                tag_relations: { include: { knowledge_tag: true } },
              },
            },
          },
        },
      },
    });

    res.json({
      success: true,
      session_id: session.id,
      quiz_type: "EXERCISE",
      lesson_id: Number(lessonId),
      total_questions: session.session_questions.length,
      questions: session.session_questions.map(formatQuestionForClient),
    });
  } catch (err) {
    console.error("Exercise start error:", err);
    res.status(500).json({ success: false, error: "ไม่สามารถเริ่มทำแบบฝึกหัดได้" });
  }
});

// ==========================================
// UC-08: POST-TEST (Current + Previous Chapters, Re-randomized on Retry)
// ==========================================
router.post("/posttest/start", async (req, res) => {
  try {
    const userId = req.user.id;
    const { lessonId } = req.body;

    if (!lessonId) {
      return res.status(400).json({ success: false, error: "กรุณาระบุบทเรียน" });
    }

    const currentLesson = await prisma.lesson.findUnique({ where: { id: Number(lessonId) } });
    if (!currentLesson) {
      return res.status(404).json({ success: false, error: "ไม่พบบทเรียน" });
    }

    const prog = await prisma.learnerProgress.findUnique({
      where: { user_id_lesson_id: { user_id: userId, lesson_id: currentLesson.id } },
    });

    if (!prog || prog.status === "LOCKED") {
      return res.status(403).json({ success: false, error: "ไม่มีสิทธิ์ทำ Post-test ของบทที่ยังถูกล็อก" });
    }

    // Load questions from current lesson and previous lessons
    const eligibleLessons = await prisma.lesson.findMany({
      where: {
        deleted_at: null,
        is_published: true,
        order_index: { lte: currentLesson.order_index },
      },
    });

    const currentQs = await prisma.question.findMany({
      where: {
        lesson_id: currentLesson.id,
        deleted_at: null,
        is_active: true,
        quiz_scope: { in: ["POSTTEST", "ALL"] },
      },
    });

    const prevLessonIds = eligibleLessons
      .filter((l) => l.id !== currentLesson.id)
      .map((l) => l.id);

    const prevQs =
      prevLessonIds.length > 0
        ? await prisma.question.findMany({
            where: {
              lesson_id: { in: prevLessonIds },
              deleted_at: null,
              is_active: true,
              quiz_scope: { in: ["POSTTEST", "ALL"] },
            },
          })
        : [];

    // Mix: prioritize current chapter (up to 7) + previous chapters (up to 3) = 10 questions
    const chosenCurrent = shuffleArray(currentQs).slice(0, prevQs.length > 0 ? 7 : 10);
    const chosenPrev = shuffleArray(prevQs).slice(0, 10 - chosenCurrent.length);
    const combined = shuffleArray([...chosenCurrent, ...chosenPrev]);

    if (combined.length === 0) {
      return res.status(400).json({ success: false, error: "ยังไม่มีข้อสอบ Post-test ในระบบ" });
    }

    const prevCount = await prisma.quizSession.count({
      where: { user_id: userId, quiz_type: "POSTTEST", lesson_id: currentLesson.id },
    });

    const session = await prisma.quizSession.create({
      data: {
        user_id: userId,
        lesson_id: currentLesson.id,
        quiz_type: "POSTTEST",
        attempt_number: prevCount + 1,
        session_questions: {
          create: combined.map((q, idx) => ({
            question_id: q.id,
            order_index: idx + 1,
          })),
        },
      },
      include: {
        session_questions: {
          orderBy: { order_index: "asc" },
          include: {
            question: {
              include: {
                lesson: true,
                options: { orderBy: { option_key: "asc" } },
                tag_relations: { include: { knowledge_tag: true } },
              },
            },
          },
        },
      },
    });

    res.json({
      success: true,
      session_id: session.id,
      quiz_type: "POSTTEST",
      lesson_id: currentLesson.id,
      attempt_number: session.attempt_number,
      total_questions: session.session_questions.length,
      questions: session.session_questions.map(formatQuestionForClient),
    });
  } catch (err) {
    console.error("Posttest start error:", err);
    res.status(500).json({ success: false, error: "ไม่สามารถเริ่มแบบทดสอบหลังเรียนได้" });
  }
});

// ==========================================
// UC-09: QUESTION BANK (Search, Filter, Single/Random Practice)
// ==========================================
router.get("/question-bank", async (req, res) => {
  try {
    const { search, tagId, difficulty, lessonId } = req.query;

    const where = {
      deleted_at: null,
      is_active: true,
      quiz_scope: { in: ["QUESTION_BANK", "ALL"] },
      ...(search ? { question_text: { contains: String(search), mode: "insensitive" } } : {}),
      ...(difficulty ? { difficulty: String(difficulty).toUpperCase() } : {}),
      ...(lessonId ? { lesson_id: Number(lessonId) } : {}),
      ...(tagId ? { tag_relations: { some: { knowledge_tag_id: Number(tagId) } } } : {}),
    };

    const questions = await prisma.question.findMany({
      where,
      orderBy: { id: "asc" },
      include: {
        lesson: true,
        options: { orderBy: { option_key: "asc" } },
        tag_relations: { include: { knowledge_tag: true } },
      },
    });

    // Do NOT include is_correct or explanation before submission
    const sanitized = questions.map((q) => ({
      id: q.id,
      lesson_id: q.lesson_id,
      lesson_title: q.lesson.title,
      question_text: q.question_text,
      code_snippet: q.code_snippet,
      question_type: q.question_type,
      difficulty: q.difficulty,
      tags: q.tag_relations.map((tr) => ({
        id: tr.knowledge_tag.id,
        name: tr.knowledge_tag.tag_name,
      })),
      options: q.options.map((o) => ({
        option_key: o.option_key,
        option_text: o.option_text,
      })),
    }));

    res.json({ success: true, questions: sanitized });
  } catch (err) {
    res.status(500).json({ success: false, error: "ไม่สามารถโหลดคลังโจทย์ได้" });
  }
});

// Submit single Question Bank practice answer (Immediate check + Knowledge Level update)
router.post("/question-bank/:questionId/submit", async (req, res) => {
  try {
    const userId = req.user.id;
    const questionId = Number(req.params.questionId);
    const { selectedOption } = req.body;

    if (!selectedOption) {
      return res.status(400).json({ success: false, error: "กรุณาเลือกคำตอบก่อนส่ง" });
    }

    const question = await prisma.question.findFirst({
      where: { id: questionId, deleted_at: null },
      include: {
        options: true,
        tag_relations: { include: { knowledge_tag: true } },
      },
    });

    if (!question) {
      return res.status(404).json({ success: false, error: "ไม่พบโจทย์คำถาม" });
    }

    const correctOpt = question.options.find((o) => o.is_correct);
    const isCorrect = correctOpt && correctOpt.option_key === selectedOption;
    const primaryTagId = question.tag_relations[0]?.knowledge_tag_id || null;

    const prevAttempts = await prisma.answerAttempt.count({
      where: { user_id: userId, question_id: questionId, quiz_type: "QUESTION_BANK" },
    });

    const result = await prisma.$transaction(async (tx) => {
      const attempt = await tx.answerAttempt.create({
        data: {
          user_id: userId,
          question_id: questionId,
          lesson_id: question.lesson_id,
          knowledge_tag_id: primaryTagId,
          quiz_type: "QUESTION_BANK",
          selected_answer: selectedOption,
          is_correct: Boolean(isCorrect),
          attempt_number: prevAttempts + 1,
        },
      });

      const updatedKnowledge = await updateLearnerKnowledgeFromAttempt(
        tx,
        userId,
        primaryTagId,
        Boolean(isCorrect)
      );

      return { attempt, updatedKnowledge };
    });

    res.json({
      success: true,
      is_correct: Boolean(isCorrect),
      correct_option: correctOpt?.option_key,
      explanation: question.explanation,
      updated_knowledge: result.updatedKnowledge,
    });
  } catch (err) {
    console.error("Question bank submit error:", err);
    res.status(500).json({ success: false, error: "ไม่สามารถบันทึกคำตอบคลังโจทย์ได้" });
  }
});

// ==========================================
// UC-10, UC-12, UC-13, UC-15: SUBMIT SINGLE ANSWER IN QUIZ SESSION
// ==========================================
router.post("/sessions/:sessionId/answer", async (req, res) => {
  try {
    const userId = req.user.id;
    const sessionId = Number(req.params.sessionId);
    const { questionId, selectedOption } = req.body;

    if (!questionId || !selectedOption) {
      return res.status(400).json({ success: false, error: "ข้อมูลคำถามหรือคำตอบไม่ครบถ้วน" });
    }

    const session = await prisma.quizSession.findFirst({
      where: { id: sessionId, user_id: userId },
    });

    if (!session) {
      return res.status(404).json({ success: false, error: "ไม่พบเซสชันการสอบ" });
    }

    if (session.status === "COMPLETED") {
      return res.status(400).json({ success: false, error: "แบบทดสอบนี้ถูกส่งเรียบร้อยแล้ว" });
    }

    const sq = await prisma.quizSessionQuestion.findUnique({
      where: {
        quiz_session_id_question_id: {
          quiz_session_id: sessionId,
          question_id: Number(questionId),
        },
      },
      include: {
        question: {
          include: {
            options: true,
            tag_relations: { include: { knowledge_tag: true } },
          },
        },
      },
    });

    if (!sq) {
      return res.status(404).json({ success: false, error: "ไม่พบข้อคำถามในแบบทดสอบนี้" });
    }

    const correctOpt = sq.question.options.find((o) => o.is_correct);
    const isCorrect = Boolean(correctOpt && correctOpt.option_key === selectedOption);

    // For EXERCISE: check immediately and record AnswerAttempt + Knowledge Level real-time
    if (session.quiz_type === "EXERCISE") {
      if (sq.selected_option !== null) {
        return res.status(400).json({
          success: false,
          error: "ข้อนี้ได้ส่งคำตอบและตรวจผลไปแล้ว (ป้องกันการบันทึกซ้ำ)",
        });
      }

      const primaryTagId = sq.question.tag_relations[0]?.knowledge_tag_id || null;

      const updated = await prisma.$transaction(async (tx) => {
        const updatedSq = await tx.quizSessionQuestion.update({
          where: { id: sq.id },
          data: {
            selected_option: selectedOption,
            is_correct: isCorrect,
            answered_at: new Date(),
          },
        });

        await tx.answerAttempt.create({
          data: {
            user_id: userId,
            question_id: sq.question_id,
            lesson_id: sq.question.lesson_id,
            knowledge_tag_id: primaryTagId,
            quiz_session_id: sessionId,
            quiz_type: "EXERCISE",
            selected_answer: selectedOption,
            is_correct: isCorrect,
            attempt_number: session.attempt_number,
          },
        });

        const knowledge = await updateLearnerKnowledgeFromAttempt(
          tx,
          userId,
          primaryTagId,
          isCorrect
        );

        return { updatedSq, knowledge };
      });

      return res.json({
        success: true,
        immediate_feedback: true,
        is_correct: isCorrect,
        correct_option: correctOpt?.option_key,
        explanation: sq.question.explanation,
        updated_knowledge: updated.knowledge,
      });
    }

    // For PRETEST and POSTTEST: allow changing selected answer prior to final submission
    await prisma.quizSessionQuestion.update({
      where: { id: sq.id },
      data: {
        selected_option: selectedOption,
        is_correct: isCorrect,
        answered_at: new Date(),
      },
    });

    res.json({
      success: true,
      immediate_feedback: false,
      message: "บันทึกคำตอบชั่วคราวแล้ว",
    });
  } catch (err) {
    console.error("Session answer error:", err);
    res.status(500).json({ success: false, error: "ไม่สามารถบันทึกคำตอบได้" });
  }
});

// ==========================================
// UC-14, UC-17, UC-18: COMPLETE & EVALUATE QUIZ SESSION
// ==========================================
router.post("/sessions/:sessionId/complete", async (req, res) => {
  try {
    const userId = req.user.id;
    const sessionId = Number(req.params.sessionId);

    const session = await prisma.quizSession.findFirst({
      where: { id: sessionId, user_id: userId },
      include: {
        lesson: true,
        session_questions: {
          orderBy: { order_index: "asc" },
          include: {
            question: {
              include: {
                lesson: true,
                options: true,
                tag_relations: { include: { knowledge_tag: true } },
              },
            },
          },
        },
      },
    });

    if (!session) {
      return res.status(404).json({ success: false, error: "ไม่พบเซสชันการสอบ" });
    }

    if (session.status === "COMPLETED") {
      const existingResult = await prisma.testResult.findUnique({
        where: { quiz_session_id: sessionId },
      });
      return res.json({
        success: true,
        alreadyCompleted: true,
        result: existingResult,
      });
    }

    const totalQuestions = session.session_questions.length;
    let correctAnswers = 0;

    // Record AnswerAttempts for PRETEST / POSTTEST on final submission (EXERCISE already recorded per question)
    await prisma.$transaction(async (tx) => {
      for (const sq of session.session_questions) {
        const correctOpt = sq.question.options.find((o) => o.is_correct);
        const isCorrect = Boolean(
          sq.selected_option && correctOpt && correctOpt.option_key === sq.selected_option
        );
        if (isCorrect) correctAnswers++;

        if (session.quiz_type === "PRETEST" || session.quiz_type === "POSTTEST") {
          const primaryTagId = sq.question.tag_relations[0]?.knowledge_tag_id || null;

          await tx.quizSessionQuestion.update({
            where: { id: sq.id },
            data: { is_correct: isCorrect },
          });

          await tx.answerAttempt.create({
            data: {
              user_id: userId,
              question_id: sq.question_id,
              lesson_id: sq.question.lesson_id,
              knowledge_tag_id: primaryTagId,
              quiz_session_id: sessionId,
              quiz_type: session.quiz_type,
              selected_answer: sq.selected_option || "UNANSWERED",
              is_correct: isCorrect,
              attempt_number: session.attempt_number,
            },
          });

          await updateLearnerKnowledgeFromAttempt(tx, userId, primaryTagId, isCorrect);
        }
      }

      await tx.quizSession.update({
        where: { id: sessionId },
        data: { status: "COMPLETED", completed_at: new Date() },
      });
    });

    const scorePercentage =
      totalQuestions > 0 ? Math.round((correctAnswers / totalQuestions) * 10000) / 100 : 0;

    // ------------------------------------------
    // CASE 1: PRE-TEST EVALUATION & LEARNING PATH
    // ------------------------------------------
    if (session.quiz_type === "PRETEST") {
      const byLesson = {};
      for (const sq of session.session_questions) {
        const lid = sq.question.lesson_id;
        if (!byLesson[lid]) {
          byLesson[lid] = {
            lesson_id: lid,
            lesson_title: sq.question.lesson.title,
            order_index: sq.question.lesson.order_index,
            total: 0,
            correct: 0,
          };
        }
        byLesson[lid].total++;
        const correctOpt = sq.question.options.find((o) => o.is_correct);
        if (sq.selected_option && correctOpt && correctOpt.option_key === sq.selected_option) {
          byLesson[lid].correct++;
        }
      }

      const chapterBreakdown = Object.values(byLesson)
        .sort((a, b) => a.order_index - b.order_index)
        .map((c) => ({
          ...c,
          percentage: c.total > 0 ? Math.round((c.correct / c.total) * 10000) / 100 : 0,
        }));

      const pathEvaluation = await applyPretestLearningPath(userId, chapterBreakdown);

      const testResult = await prisma.testResult.create({
        data: {
          user_id: userId,
          quiz_session_id: sessionId,
          quiz_type: "PRETEST",
          total_questions: totalQuestions,
          correct_answers: correctAnswers,
          score_percentage: scorePercentage,
          chapter_breakdown: chapterBreakdown,
          attempt_number: session.attempt_number,
        },
      });

      return res.json({
        success: true,
        quiz_type: "PRETEST",
        result: testResult,
        chapter_breakdown: chapterBreakdown,
        learning_path: pathEvaluation,
        review_items: session.session_questions.map((sq) => {
          const correctOpt = sq.question.options.find((o) => o.is_correct);
          return {
            order_index: sq.order_index,
            question_text: sq.question.question_text,
            selected_option: sq.selected_option,
            correct_option: correctOpt?.option_key,
            is_correct: sq.selected_option === correctOpt?.option_key,
            explanation: sq.question.explanation,
          };
        }),
      });
    }

    // ------------------------------------------
    // CASE 2: EXERCISE SUMMARY & READINESS CHECK
    // ------------------------------------------
    if (session.quiz_type === "EXERCISE") {
      const lessonTopics = await prisma.lessonTopic.findMany({
        where: { lesson_id: session.lesson_id },
        include: { knowledge_tag: true, lesson: true },
      });

      const knowledgeRecords = await prisma.learnerKnowledge.findMany({
        where: {
          user_id: userId,
          knowledge_tag_id: { in: lessonTopics.map((t) => t.knowledge_tag_id) },
        },
        include: { knowledge_tag: true },
      });

      const recommendations = buildReviewRecommendations(knowledgeRecords, lessonTopics);
      const readyForPosttest =
        lessonTopics.length > 0 &&
        lessonTopics.every((lt) => {
          const rec = knowledgeRecords.find((r) => r.knowledge_tag_id === lt.knowledge_tag_id);
          return rec && rec.total_attempts > 0 && rec.knowledge_level >= 80;
        });

      const testResult = await prisma.testResult.create({
        data: {
          user_id: userId,
          quiz_session_id: sessionId,
          lesson_id: session.lesson_id,
          quiz_type: "EXERCISE",
          total_questions: totalQuestions,
          correct_answers: correctAnswers,
          score_percentage: scorePercentage,
          attempt_number: session.attempt_number,
        },
      });

      return res.json({
        success: true,
        quiz_type: "EXERCISE",
        result: testResult,
        ready_for_posttest: readyForPosttest,
        recommendations,
      });
    }

    // ------------------------------------------
    // CASE 3: POST-TEST EVALUATION & LESSON UNLOCK
    // ------------------------------------------
    if (session.quiz_type === "POSTTEST") {
      const lessonTopics = await prisma.lessonTopic.findMany({
        where: { lesson_id: session.lesson_id },
        include: { knowledge_tag: true },
      });

      const knowledgeRecords = await prisma.learnerKnowledge.findMany({
        where: {
          user_id: userId,
          knowledge_tag_id: { in: lessonTopics.map((t) => t.knowledge_tag_id) },
        },
      });

      const topicKnowledgeList = lessonTopics.map((lt) => {
        const rec = knowledgeRecords.find((r) => r.knowledge_tag_id === lt.knowledge_tag_id);
        return {
          knowledge_tag_id: lt.knowledge_tag_id,
          tag_name: lt.knowledge_tag.tag_name,
          knowledge_level: rec && rec.total_attempts > 0 ? rec.knowledge_level : null,
        };
      });

      const passEval = evaluatePosttestPassRules(scorePercentage, topicKnowledgeList);
      let unlockedNextLesson = null;

      if (passEval.passed && session.lesson) {
        // Mark current lesson COMPLETED
        await prisma.learnerProgress.upsert({
          where: { user_id_lesson_id: { user_id: userId, lesson_id: session.lesson_id } },
          update: { status: "COMPLETED", reading_percent: 100, completed_at: new Date() },
          create: {
            user_id: userId,
            lesson_id: session.lesson_id,
            status: "COMPLETED",
            reading_percent: 100,
            completed_at: new Date(),
          },
        });

        // Update LearningPathItem for current lesson
        const lp = await prisma.learningPath.findUnique({ where: { user_id: userId } });
        if (lp) {
          await prisma.learningPathItem.updateMany({
            where: { learning_path_id: lp.id, lesson_id: session.lesson_id },
            data: { status: "COMPLETED", reason: `ผ่าน Post-test (${scorePercentage}%)` },
          });
        }

        // Find and unlock next lesson
        const nextLesson = await prisma.lesson.findFirst({
          where: {
            deleted_at: null,
            is_published: true,
            order_index: { gt: session.lesson.order_index },
          },
          orderBy: { order_index: "asc" },
        });

        if (nextLesson) {
          unlockedNextLesson = nextLesson;
          await prisma.lessonUnlock.upsert({
            where: { user_id_lesson_id: { user_id: userId, lesson_id: nextLesson.id } },
            update: { unlock_type: "POSTTEST_PASS" },
            create: {
              user_id: userId,
              lesson_id: nextLesson.id,
              unlock_type: "POSTTEST_PASS",
            },
          });

          const nextProg = await prisma.learnerProgress.findUnique({
            where: { user_id_lesson_id: { user_id: userId, lesson_id: nextLesson.id } },
          });

          if (!nextProg || nextProg.status === "LOCKED") {
            await prisma.learnerProgress.upsert({
              where: { user_id_lesson_id: { user_id: userId, lesson_id: nextLesson.id } },
              update: { status: "UNLOCKED" },
              create: {
                user_id: userId,
                lesson_id: nextLesson.id,
                status: "UNLOCKED",
              },
            });
          }

          if (lp) {
            await prisma.learningPathItem.updateMany({
              where: { learning_path_id: lp.id, lesson_id: nextLesson.id, status: "LOCKED" },
              data: { status: "UNLOCKED", reason: `ปลดล็อกหลังจากผ่าน ${session.lesson.title}` },
            });
          }
        }
      }

      const testResult = await prisma.testResult.create({
        data: {
          user_id: userId,
          quiz_session_id: sessionId,
          lesson_id: session.lesson_id,
          quiz_type: "POSTTEST",
          total_questions: totalQuestions,
          correct_answers: correctAnswers,
          score_percentage: scorePercentage,
          passed: passEval.passed,
          attempt_number: session.attempt_number,
        },
      });

      return res.json({
        success: true,
        quiz_type: "POSTTEST",
        result: testResult,
        passed: passEval.passed,
        reasons: passEval.reasons,
        weak_topics: passEval.weakTopics,
        unlocked_next_lesson: unlockedNextLesson,
        review_items: session.session_questions.map((sq) => {
          const correctOpt = sq.question.options.find((o) => o.is_correct);
          return {
            order_index: sq.order_index,
            question_text: sq.question.question_text,
            selected_option: sq.selected_option,
            correct_option: correctOpt?.option_key,
            is_correct: sq.selected_option === correctOpt?.option_key,
            explanation: sq.question.explanation,
          };
        }),
      });
    }
  } catch (err) {
    console.error("Complete session error:", err);
    res.status(500).json({ success: false, error: "ไม่สามารถประมวลผลคะแนนได้" });
  }
});

// ==========================================
// UC-11 & UC-19: AI RECOMMENDATION / HINT
// ==========================================
router.post("/ai-hint", async (req, res) => {
  try {
    const userId = req.user.id;
    const { questionId, contextType } = req.body;

    if (!questionId) {
      return res.status(400).json({ success: false, error: "กรุณาระบุรหัสคำถาม" });
    }

    const question = await prisma.question.findFirst({
      where: { id: Number(questionId), deleted_at: null },
      include: {
        lesson: true,
        options: { orderBy: { option_key: "asc" } },
        tag_relations: { include: { knowledge_tag: true } },
      },
    });

    if (!question) {
      return res.status(404).json({ success: false, error: "ไม่พบคำถาม" });
    }

    const primaryTag = question.tag_relations[0]?.knowledge_tag || null;
    let knowledgeLevel = null;

    if (primaryTag) {
      const lk = await prisma.learnerKnowledge.findUnique({
        where: {
          user_id_knowledge_tag_id: {
            user_id: userId,
            knowledge_tag_id: primaryTag.id,
          },
        },
      });
      if (lk && lk.total_attempts > 0) {
        knowledgeLevel = lk.knowledge_level;
      }
    }

    const aiResult = await generateLearningRecommendation({
      userId,
      question,
      lessonTitle: question.lesson?.title,
      knowledgeTagName: primaryTag?.tag_name || "OOP",
      learnerKnowledgeLevel: knowledgeLevel,
      contextType: contextType || "EXERCISE_HINT",
    });

    res.json({
      success: true,
      ...aiResult,
    });
  } catch (err) {
    console.error("AI Hint endpoint error:", err);
    res.status(500).json({ success: false, error: "ไม่สามารถสร้างคำแนะนำได้ในขณะนี้" });
  }
});

module.exports = router;
