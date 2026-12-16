const express = require("express");
const { prisma } = require("../db");
const { authenticateToken, requireRole } = require("../middleware/auth.middleware");
const {
  applyMasteryAttempts,
  ensureInitialLearnerState,
  applyPretestLearningPath,
  applyPosttestOutcome,
  getLessonTopicKnowledge,
  buildReviewRecommendations,
} = require("../services/adaptive.service");
const {
  QUIZ_TYPES,
  getChoices,
  resolveCorrectKey,
  formatOptions,
  isValidOptionKey,
  shuffle,
  round2,
  canonicalTypeName,
  getOrCreateQuiz,
  COURSE_TEST_PER_LESSON,
} = require("../services/quiz.service");
const { generateLearningRecommendation } = require("../services/ai.service");

const router = express.Router();
router.use(authenticateToken, requireRole("STUDENT"));

const PASS_PERCENT = 80;
// Course tests (Pre-test and the course Post-test) take whole-course rounds with no lesson
const COURSE_TESTS = ["PRETEST", "FINAL"];
// AI hints are allowed only in Exercise rounds (team decision, 16 Dec 2026)
const REVEAL_TYPES = ["EXERCISE", "BANK"];

const questionInclude = {
  knowledgeTag: { include: { lessonTags: { include: { lesson: true } } } },
  level: true,
};

/* ---------------------------------------------------------------- helpers */

function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function bad(res, status, error) {
  return res.status(status).json({ success: false, error });
}

function questionLesson(question) {
  return question.knowledgeTag?.lessonTags?.[0]?.lesson || null;
}

// Client view of a question: never contains the answer key or explanation
function formatQuestion(question) {
  const lesson = questionLesson(question);
  return {
    id: question.questionId,
    question_id: question.questionId,
    lesson_id: lesson?.lessonId ?? null,
    lesson_title: lesson?.lessonName ?? "",
    order_index: lesson?.orderIndex ?? null,
    question_text: question.questionText,
    question_type: question.questionType,
    code_snippet: question.questionData?.codeSnippet || question.questionData?.code || null,
    difficulty: question.level?.levelName || "MEDIUM",
    tags: question.knowledgeTag
      ? [{ id: question.knowledgeTag.tagId, knowledge_tag_id: question.knowledgeTag.tagId, name: question.knowledgeTag.tagName }]
      : [],
    options: formatOptions(question),
  };
}

function selectedKeyOf(submission) {
  return submission?.submittedAnswer?.selected_option ?? null;
}

async function tagIdsOfLesson(lessonId) {
  const rows = await prisma.lessonTag.findMany({ where: { lessonId }, select: { tagId: true } });
  return rows.map((r) => r.tagId);
}

function usableQuestionsWhere(extra = {}) {
  return { questionType: "MULTIPLE_CHOICE", ...extra };
}

async function lessonProgress(userId, lessonId) {
  return prisma.learningProgress.findUnique({ where: { userId_lessonId: { userId, lessonId } } });
}

/* ----------------------------------------------------- question selection */

// Pre-test and course Post-test: COURSE_TEST_PER_LESSON questions from every chapter.
// excludeIds: questions to avoid when the chapter has enough others (the course Post-test
// prefers questions the learner did not get in the Pre-test).
async function pickCourseTestQuestions(excludeIds = new Set()) {
  const lessons = await prisma.lesson.findMany({
    orderBy: { orderIndex: "asc" },
    include: { lessonTags: { select: { tagId: true } } },
  });

  const pools = await Promise.all(
    lessons.map((l) =>
      prisma.question.findMany({
        where: usableQuestionsWhere({ tagId: { in: l.lessonTags.map((t) => t.tagId) } }),
        select: { questionId: true },
      })
    )
  );
  const picked = pools.flatMap((pool) => {
    const fresh = shuffle(pool.filter((q) => !excludeIds.has(q.questionId)));
    const seen = shuffle(pool.filter((q) => excludeIds.has(q.questionId)));
    return [...fresh, ...seen].slice(0, COURSE_TEST_PER_LESSON);
  });
  return shuffle(picked).map((q) => q.questionId);
}

async function pretestQuestionIdsOf(userId) {
  const rows = await prisma.resultQuestion.findMany({
    where: { result: { userId, quiz: { lessonId: null, quizType: { typeName: { in: QUIZ_TYPES.PRETEST } } } } },
    select: { questionId: true },
  });
  return new Set(rows.map((r) => r.questionId));
}

async function pickLessonQuestions(lessonId, count, tagId = null) {
  const tagIds = tagId ? [tagId] : await tagIdsOfLesson(lessonId);
  const pool = await prisma.question.findMany({
    where: usableQuestionsWhere({ tagId: { in: tagIds } }),
    select: { questionId: true },
  });
  return shuffle(pool).slice(0, count).map((q) => q.questionId);
}

// R9: prefer questions this learner has not seen in earlier Post-test rounds of the lesson
async function pickPosttestQuestions(userId, quizId, lessonId, count) {
  const tagIds = await tagIdsOfLesson(lessonId);
  const [pool, used] = await Promise.all([
    prisma.question.findMany({ where: usableQuestionsWhere({ tagId: { in: tagIds } }), select: { questionId: true } }),
    prisma.resultQuestion.findMany({
      where: { result: { userId, quizId } },
      select: { questionId: true },
    }),
  ]);
  const usedIds = new Set(used.map((u) => u.questionId));
  const fresh = shuffle(pool.filter((q) => !usedIds.has(q.questionId)));
  const seen = shuffle(pool.filter((q) => usedIds.has(q.questionId)));
  return [...fresh, ...seen].slice(0, count).map((q) => q.questionId);
}

// Latest completed Pre-test score next to the course Post-test score (for system evaluation)
async function pretestComparison(tx, userId, posttestScore) {
  const pre = await tx.result.findFirst({
    where: { userId, status: "COMPLETED", quiz: { lessonId: null, quizType: { typeName: { in: QUIZ_TYPES.PRETEST } } } },
    orderBy: { testDate: "desc" },
  });
  if (!pre) return null;
  const preScore = round2(pre.score ?? 0);
  return { pretest_score: preScore, posttest_score: posttestScore, gain: round2(posttestScore - preScore) };
}

/* ------------------------------------------------------------ round payload */

async function buildRoundPayload(result, canonical, resumed) {
  const [rows, submissions] = await Promise.all([
    prisma.resultQuestion.findMany({
      where: { resultId: result.resultId },
      orderBy: { orderNo: "asc" },
      include: { question: { include: questionInclude } },
    }),
    prisma.submission.findMany({
      where: { resultId: result.resultId },
      include: { submissionResult: true },
    }),
  ]);
  const subByQuestion = new Map(submissions.map((s) => [s.questionId, s]));
  const reveal = REVEAL_TYPES.includes(canonical);

  const questions = rows.map((row) => {
    const sub = subByQuestion.get(row.questionId);
    const item = { ...formatQuestion(row.question), order_no: row.orderNo, selected_option: selectedKeyOf(sub) };
    if (reveal && sub) {
      // Exercise answers already checked earlier in this round
      item.submitted = true;
      item.is_correct = sub.submissionResult?.isPassed ?? false;
      item.correct_option = resolveCorrectKey(row.question);
      item.explanation = row.question.explanation;
    }
    return item;
  });

  return {
    success: true,
    session_id: result.resultId,
    sessionId: result.resultId,
    result_id: result.resultId,
    quiz_type: canonical,
    lesson_id: result.quiz?.lessonId ?? null,
    resumed,
    started_at: result.startedAt,
    hint_used_count: result.hintUsedCount,
    questions,
  };
}

async function startRound(req, res, next, canonical) {
  try {
    const userId = req.user.id;
    let lessonId = null;
    let tagId = null;

    if (!COURSE_TESTS.includes(canonical)) {
      lessonId = parseId(req.body?.lessonId);
      if (!lessonId) return bad(res, 400, "รหัสบทเรียนไม่ถูกต้อง");
      if (req.body?.tagId !== undefined && req.body?.tagId !== null && req.body?.tagId !== "") {
        tagId = parseId(req.body.tagId);
        if (!tagId) return bad(res, 400, "รหัสหัวข้อไม่ถูกต้อง");
      }
    }

    await ensureInitialLearnerState(userId);

    if (lessonId) {
      const lesson = await prisma.lesson.findUnique({ where: { lessonId } });
      if (!lesson) return bad(res, 404, "ไม่พบบทเรียน");

      const progress = await lessonProgress(userId, lessonId);
      if (!progress?.isUnlocked) return bad(res, 403, progress?.reason || "บทเรียนนี้ยังถูกล็อกอยู่");

      if (tagId) {
        const lessonTagIds = await tagIdsOfLesson(lessonId);
        if (!lessonTagIds.includes(tagId)) return bad(res, 400, "หัวข้อนี้ไม่อยู่ในบทเรียนที่เลือก");
      }

      // The chapter Quiz opens with the chapter: reading and the Exercise are not required first
      // (team decision, 16 Dec 2026)
    }

    if (canonical === "FINAL") {
      // The course Post-test opens once every chapter Quiz has been passed
      const [lessonCount, passedCount] = await Promise.all([
        prisma.lesson.count(),
        prisma.learningProgress.count({ where: { userId, isPassed: true } }),
      ]);
      if (lessonCount === 0 || passedCount < lessonCount) {
        return bad(res, 403, "กรุณาผ่านแบบทดสอบท้ายบท (Quiz) ให้ครบทุกบทก่อนทำแบบทดสอบหลังเรียน (Post-test)");
      }
    }

    const quiz = await getOrCreateQuiz(canonical, lessonId);

    if (canonical === "PRETEST") {
      // The Pre-test can be taken once (an unfinished round can still be resumed below)
      const done = await prisma.result.count({ where: { userId, quizId: quiz.quizId, status: "COMPLETED" } });
      if (done > 0) return bad(res, 403, "ทำแบบทดสอบก่อนเรียน (Pre-test) ได้เพียง 1 ครั้ง และคุณทำไปแล้ว");
    }

    const open = await prisma.result.findFirst({
      where: { userId, quizId: quiz.quizId, status: "IN_PROGRESS" },
      orderBy: { startedAt: "desc" },
      include: { quiz: true },
    });
    if (open) return res.json(await buildRoundPayload(open, canonical, true));

    let questionIds;
    if (canonical === "PRETEST") questionIds = await pickCourseTestQuestions();
    else if (canonical === "FINAL") questionIds = await pickCourseTestQuestions(await pretestQuestionIdsOf(userId));
    else if (canonical === "POSTTEST") questionIds = await pickPosttestQuestions(userId, quiz.quizId, lessonId, quiz.totalQuestion);
    else questionIds = await pickLessonQuestions(lessonId, quiz.totalQuestion, tagId);

    if (questionIds.length === 0) return bad(res, 400, "ยังไม่มีข้อสอบสำหรับแบบทดสอบนี้ในคลังข้อสอบ");

    const result = await prisma.$transaction(async (tx) => {
      const created = await tx.result.create({
        data: { userId, quizId: quiz.quizId, status: "IN_PROGRESS" },
        include: { quiz: true },
      });
      await tx.resultQuestion.createMany({
        data: questionIds.map((questionId, idx) => ({ resultId: created.resultId, questionId, orderNo: idx + 1 })),
      });
      return created;
    });

    res.status(201).json(await buildRoundPayload(result, canonical, false));
  } catch (err) {
    next(err);
  }
}

async function loadOwnedResult(req, res) {
  const resultId = parseId(req.params.sessionId);
  if (!resultId) {
    bad(res, 400, "รหัสรอบการทำแบบทดสอบไม่ถูกต้อง");
    return null;
  }
  const result = await prisma.result.findUnique({
    where: { resultId },
    include: { quiz: { include: { quizType: true, lesson: true } } },
  });
  // Someone else's round is reported as missing, so ids can't be probed
  if (!result || result.userId !== req.user.id) {
    bad(res, 404, "ไม่พบรอบการทำแบบทดสอบ");
    return null;
  }
  if (result.status !== "IN_PROGRESS") {
    bad(res, 409, "รอบการทำแบบทดสอบนี้ส่งไปแล้ว");
    return null;
  }
  return result;
}

/* ---------------------------------------------------------------- routes */

// UC-05 / UC-11 / UC-13: start (or resume) a round
router.post("/pretest/start", (req, res, next) => startRound(req, res, next, "PRETEST"));
router.post("/exercise/start", (req, res, next) => startRound(req, res, next, "EXERCISE"));
router.post("/posttest/start", (req, res, next) => startRound(req, res, next, "POSTTEST"));
router.post("/final-test/start", (req, res, next) => startRound(req, res, next, "FINAL"));

// Answer one question of a round.
// EXERCISE: one answer per question (checked and revealed immediately, mastery updated now).
// PRETEST/POSTTEST: the learner may change an answer until submitting; nothing is revealed and
// mastery is updated once, from the final answers, when the round is completed.
router.post("/sessions/:sessionId/answer", async (req, res, next) => {
  try {
    const result = await loadOwnedResult(req, res);
    if (!result) return;

    const questionId = parseId(req.body?.questionId);
    if (!questionId) return bad(res, 400, "รหัสคำถามไม่ถูกต้อง");

    const inRound = await prisma.resultQuestion.findUnique({
      where: { resultId_questionId: { resultId: result.resultId, questionId } },
      include: { question: true },
    });
    if (!inRound) return bad(res, 400, "คำถามนี้ไม่อยู่ในรอบการทำแบบทดสอบนี้");

    const question = inRound.question;
    const selected = typeof req.body?.selectedOption === "string" ? req.body.selectedOption.toUpperCase() : null;
    if (!isValidOptionKey(question, selected)) return bad(res, 400, "ตัวเลือกคำตอบไม่ถูกต้อง");

    const canonical = canonicalTypeName(result.quiz?.quizType?.typeName);
    const correctKey = resolveCorrectKey(question);
    const isCorrect = correctKey !== null && selected === correctKey;
    const submittedAnswer = {
      selected_option: selected,
      answer_text: String(getChoices(question)[selected.charCodeAt(0) - 65] ?? ""),
    };
    const userId = req.user.id;

    const existing = await prisma.submission.findFirst({
      where: { resultId: result.resultId, questionId },
    });

    if (canonical === "EXERCISE") {
      if (existing) return bad(res, 409, "ส่งคำตอบข้อนี้ไปแล้ว");
      await prisma.$transaction(async (tx) => {
        await tx.submission.create({
          data: {
            userId,
            questionId,
            resultId: result.resultId,
            submittedAnswer,
            submissionResult: { create: { isPassed: isCorrect } },
          },
        });
        await applyMasteryAttempts(tx, userId, [{ tagId: question.tagId, isCorrect }]);
      });
      return res.json({
        success: true,
        saved: true,
        is_correct: isCorrect,
        correct_option: correctKey,
        explanation: question.explanation,
      });
    }

    await prisma.$transaction(async (tx) => {
      if (existing) {
        await tx.submission.update({
          where: { submissionId: existing.submissionId },
          data: { submittedAnswer, submittedAt: new Date() },
        });
        await tx.submissionResult.upsert({
          where: { submissionId: existing.submissionId },
          update: { isPassed: isCorrect },
          create: { submissionId: existing.submissionId, isPassed: isCorrect },
        });
      } else {
        await tx.submission.create({
          data: {
            userId,
            questionId,
            resultId: result.resultId,
            submittedAnswer,
            submissionResult: { create: { isPassed: isCorrect } },
          },
        });
      }
    });
    res.json({ success: true, saved: true, is_correct: null, correct_option: null, explanation: null });
  } catch (err) {
    next(err);
  }
});

// Submit a round: score it and apply the adaptive rules
router.post("/sessions/:sessionId/complete", async (req, res, next) => {
  try {
    const result = await loadOwnedResult(req, res);
    if (!result) return;

    const userId = req.user.id;
    const canonical = canonicalTypeName(result.quiz?.quizType?.typeName);
    const lessonId = result.quiz?.lessonId ?? null;

    const [rows, submissions] = await Promise.all([
      prisma.resultQuestion.findMany({
        where: { resultId: result.resultId },
        orderBy: { orderNo: "asc" },
        include: { question: { include: questionInclude } },
      }),
      prisma.submission.findMany({
        where: { resultId: result.resultId },
        include: { submissionResult: true },
      }),
    ]);
    const subByQuestion = new Map(submissions.map((s) => [s.questionId, s]));

    const total = rows.length;
    let correct = 0;
    const byLesson = new Map();
    const finalAnswers = [];
    for (const row of rows) {
      const sub = subByQuestion.get(row.questionId);
      const isCorrect = !!sub?.submissionResult?.isPassed; // unanswered counts as wrong
      if (isCorrect) correct++;
      if (sub) finalAnswers.push({ tagId: row.question.tagId, isCorrect });

      const lesson = questionLesson(row.question);
      if (lesson) {
        const agg = byLesson.get(lesson.lessonId) || {
          lesson_id: lesson.lessonId,
          order_index: lesson.orderIndex,
          lesson_title: lesson.lessonName,
          total: 0,
          correct: 0,
        };
        agg.total++;
        if (isCorrect) agg.correct++;
        byLesson.set(lesson.lessonId, agg);
      }
    }

    const scorePercentage = total ? round2((correct / total) * 100) : 0;
    const chapterBreakdown = [...byLesson.values()]
      .sort((a, b) => a.order_index - b.order_index)
      .map((c) => ({ ...c, percentage: c.total ? round2((c.correct / c.total) * 100) : 0 }));
    const testDate = new Date();
    const timeSpentSeconds = Math.max(1, Math.round((testDate - result.startedAt) / 1000));

    const outcome = await prisma.$transaction(async (tx) => {
      // Exercise answers already updated mastery one by one; tests do it here from final answers.
      // The course Post-test is an evaluation only: it changes neither knowledge nor the learning path.
      if (canonical !== "EXERCISE" && canonical !== "FINAL") await applyMasteryAttempts(tx, userId, finalAnswers);

      let passed = scorePercentage >= PASS_PERCENT;
      const extra = {};

      if (canonical === "PRETEST") {
        const path = await applyPretestLearningPath(tx, userId, chapterBreakdown);
        extra.learning_path = path;
      } else if (canonical === "POSTTEST" && lessonId) {
        const post = await applyPosttestOutcome(tx, userId, lessonId, scorePercentage);
        passed = post.evaluation.passed;
        extra.posttest = {
          passed,
          score_passed: post.evaluation.scorePassed,
          topics_passed: post.evaluation.topicsPassed,
          reasons: post.evaluation.reasons,
          weak_topics: post.evaluation.weakTopics,
          unlocked_next_lesson: post.unlockedNextLesson,
        };
        extra.recommendations = post.recommendations;
      } else if (canonical === "FINAL") {
        extra.pretest_comparison = await pretestComparison(tx, userId, scorePercentage);
      } else if (canonical === "EXERCISE" && lessonId) {
        const { records, lessonTopics } = await getLessonTopicKnowledge(tx, userId, lessonId);
        extra.recommendations = buildReviewRecommendations(
          records.filter((r) => r.knowledge_level !== null),
          lessonTopics
        );
      }

      await tx.result.update({
        where: { resultId: result.resultId },
        data: { status: "COMPLETED", score: scorePercentage, isPassed: passed, testDate },
      });
      return { passed, extra };
    });

    res.json({
      success: true,
      quiz_type: canonical,
      result: {
        result_id: result.resultId,
        lesson_id: lessonId,
        total_questions: total,
        correct_answers: correct,
        answered_questions: submissions.length,
        score_percentage: scorePercentage,
        time_spent_seconds: timeSpentSeconds,
        passed: outcome.passed,
        chapter_breakdown: COURSE_TESTS.includes(canonical) ? chapterBreakdown : [],
      },
      chapter_breakdown: chapterBreakdown,
      ...outcome.extra,
    });
  } catch (err) {
    next(err);
  }
});

// UC-14: question bank (answers are never sent in the list)
router.get("/question-bank", async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { search, difficulty } = req.query;
    const where = usableQuestionsWhere();

    if (req.query.tagId) {
      const tagId = parseId(req.query.tagId);
      if (!tagId) return bad(res, 400, "รหัสหัวข้อไม่ถูกต้อง");
      where.tagId = tagId;
    }
    if (req.query.lessonId) {
      const lessonId = parseId(req.query.lessonId);
      if (!lessonId) return bad(res, 400, "รหัสบทเรียนไม่ถูกต้อง");
      const lessonTagIds = await tagIdsOfLesson(lessonId);
      where.AND = [{ tagId: { in: lessonTagIds } }];
    }
    if (difficulty) where.level = { levelName: String(difficulty).toUpperCase() };
    if (search) where.questionText = { contains: String(search), mode: "insensitive" };

    const [questions, totalAll, solvedRows] = await Promise.all([
      prisma.question.findMany({ where, include: questionInclude, orderBy: { questionId: "asc" } }),
      prisma.question.count({ where: usableQuestionsWhere() }),
      prisma.submission.findMany({
        where: { userId, submissionResult: { isPassed: true } },
        select: { questionId: true },
        distinct: ["questionId"],
      }),
    ]);
    const solved = new Set(solvedRows.map((s) => s.questionId));

    res.json({
      success: true,
      questions: questions.map((q) => ({ ...formatQuestion(q), solved: solved.has(q.questionId) })),
      total_all: totalAll,
      solved_count: solved.size,
    });
  } catch (err) {
    next(err);
  }
});

router.post("/question-bank/:questionId/submit", async (req, res, next) => {
  try {
    const questionId = parseId(req.params.questionId);
    if (!questionId) return bad(res, 400, "รหัสคำถามไม่ถูกต้อง");

    const question = await prisma.question.findUnique({ where: { questionId } });
    if (!question || question.questionType !== "MULTIPLE_CHOICE") return bad(res, 404, "ไม่พบคำถาม");

    const selected = typeof req.body?.selectedOption === "string" ? req.body.selectedOption.toUpperCase() : null;
    if (!isValidOptionKey(question, selected)) return bad(res, 400, "ตัวเลือกคำตอบไม่ถูกต้อง");

    const correctKey = resolveCorrectKey(question);
    const isCorrect = correctKey !== null && selected === correctKey;
    const userId = req.user.id;

    await prisma.$transaction(async (tx) => {
      await tx.submission.create({
        data: {
          userId,
          questionId,
          resultId: null,
          submittedAnswer: {
            selected_option: selected,
            answer_text: String(getChoices(question)[selected.charCodeAt(0) - 65] ?? ""),
          },
          submissionResult: { create: { isPassed: isCorrect } },
        },
      });
      await applyMasteryAttempts(tx, userId, [{ tagId: question.tagId, isCorrect }]);
    });

    res.json({ success: true, is_correct: isCorrect, correct_option: correctKey, explanation: question.explanation });
  } catch (err) {
    next(err);
  }
});

// UC-12: AI hint. Only inside an open Exercise round that contains the question.
router.post("/ai-hint", async (req, res, next) => {
  try {
    const userId = req.user.id;
    const questionId = parseId(req.body?.questionId);
    if (!questionId) return bad(res, 400, "รหัสคำถามไม่ถูกต้อง");
    const contextType = String(req.body?.contextType || "EXERCISE_HINT").slice(0, 50);

    const question = await prisma.question.findUnique({ where: { questionId }, include: questionInclude });
    if (!question) return bad(res, 404, "ไม่พบคำถาม");

    let resultIdGiven = null;
    if (req.body?.resultId !== undefined && req.body?.resultId !== null) {
      resultIdGiven = parseId(req.body.resultId);
      if (!resultIdGiven) return bad(res, 400, "รหัสรอบการทำแบบทดสอบไม่ถูกต้อง");
    }

    // Open rounds of this learner that contain the question (the UI doesn't send resultId)
    const openRounds = await prisma.result.findMany({
      where: {
        userId,
        status: "IN_PROGRESS",
        ...(resultIdGiven ? { resultId: resultIdGiven } : { questions: { some: { questionId } } }),
      },
      include: { quiz: { include: { quizType: true } } },
    });
    const typed = openRounds.map((r) => ({ r, type: canonicalTypeName(r.quiz?.quizType?.typeName) }));

    const exercise = typed.find((t) => t.type === "EXERCISE");
    // Refused when the question also sits in an open test round, or no Exercise round holds it
    if (!exercise || typed.some((t) => t.type !== "EXERCISE")) {
      return bad(res, 403, "ใช้คำแนะนำ AI ได้เฉพาะระหว่างทำแบบฝึกหัดระหว่างเรียนเท่านั้น");
    }
    await prisma.result.update({
      where: { resultId: exercise.r.resultId },
      data: { hintUsedCount: { increment: 1 } },
    });
    const hintUsedCount = exercise.r.hintUsedCount + 1;

    const tag = question.knowledgeTag;
    const mastery = tag
      ? await prisma.userMastery.findUnique({ where: { userId_tagId: { userId, tagId: tag.tagId } } })
      : null;
    const attempts = mastery ? mastery.correctCount + mastery.wrongCount : 0;

    const ai = await generateLearningRecommendation({
      userId,
      question,
      lessonTitle: questionLesson(question)?.lessonName,
      knowledgeTagName: tag?.tagName,
      learnerKnowledgeLevel: attempts > 0 ? mastery.masteryScore : null,
      contextType,
    });

    res.json({
      success: true,
      recommendation: ai.recommendation,
      hint: ai.recommendation,
      is_fallback: ai.is_fallback,
      provider: ai.provider,
      hint_used_count: hintUsedCount,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
