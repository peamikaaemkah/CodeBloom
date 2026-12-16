const express = require("express");
const { prisma } = require("../db");
const { authenticateToken, requireRole } = require("../middleware/auth.middleware");
const { QUIZ_TYPES, OPTION_KEYS, resolveCorrectKey, canonicalTypeName, round2 } = require("../services/quiz.service");
const { packContent, unpackContent } = require("../services/content.service");

const router = express.Router();
router.use(authenticateToken, requireRole("ADMIN"));

const STUDENT_ROLE = "STUDENT";
const LEVELS = ["EASY", "MEDIUM", "HARD"];
const MAX_CHOICES = 8;

/* ---------------------------------------------------------------- helpers */

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function parseId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function requireId(value, label = "รหัส") {
  const id = parseId(value);
  if (!id) throw new HttpError(400, `${label}ไม่ถูกต้อง`);
  return id;
}

function str(value) {
  return typeof value === "string" ? value.trim() : "";
}

function hasKey(body, ...keys) {
  return keys.some((k) => Object.prototype.hasOwnProperty.call(body, k));
}

// Wraps a handler: HttpError -> its status, unique-constraint race -> 409, rest -> global handler
function handle(fn) {
  return async (req, res, next) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof HttpError) return res.status(err.status).json({ success: false, error: err.message });
      if (err.code === "P2002") return res.status(409).json({ success: false, error: "ข้อมูลซ้ำกับที่มีอยู่แล้วในระบบ" });
      next(err);
    }
  };
}

/* ---------------------------------------------------------------- overview */

router.get(
  "/overview",
  handle(async (req, res) => {
    const [students, lessons, tags, questionCount, completedResults, masteries, submissionStats] = await Promise.all([
      prisma.user.findMany({
        where: { role: { roleName: STUDENT_ROLE } },
        orderBy: { userId: "asc" },
        include: {
          learningPath: { select: { pathId: true } },
          learningProgress: { select: { isPassed: true } },
          results: { where: { status: "COMPLETED" }, select: { testDate: true } },
        },
      }),
      prisma.lesson.findMany({ orderBy: { orderIndex: "asc" } }),
      prisma.knowledgeTag.findMany({
        orderBy: { tagId: "asc" },
        include: { lessonTags: true, _count: { select: { questions: true } } },
      }),
      prisma.question.count(),
      prisma.result.findMany({
        where: { status: "COMPLETED" },
        orderBy: { testDate: "desc" },
        include: { user: { select: { name: true, username: true } }, quiz: { include: { quizType: true, lesson: true } } },
      }),
      prisma.userMastery.findMany(),
      prisma.submissionResult.groupBy({ by: ["isPassed"], _count: { _all: true } }),
    ]);

    const totalLessons = lessons.length;
    const studentRows = students.map((u) => {
      const passed = u.learningProgress.filter((p) => p.isPassed).length;
      const lastActivity = u.results.reduce((max, r) => (r.testDate && (!max || r.testDate > max) ? r.testDate : max), null);
      return {
        id: u.userId,
        name: u.name || u.username,
        username: u.username,
        email: u.email,
        hasPretest: !!u.learningPath,
        progressPct: totalLessons ? Math.round((passed / totalLessons) * 100) : 0,
        passedLessons: passed,
        attempts: u.results.length,
        lastActivity,
      };
    });

    const masteryByTag = new Map();
    for (const m of masteries) {
      const agg = masteryByTag.get(m.tagId) || { correct: 0, wrong: 0 };
      agg.correct += m.correctCount;
      agg.wrong += m.wrongCount;
      masteryByTag.set(m.tagId, agg);
    }
    const tagStats = tags.map((t) => {
      const agg = masteryByTag.get(t.tagId) || { correct: 0, wrong: 0 };
      const attempts = agg.correct + agg.wrong;
      return {
        id: t.tagId,
        tag_name: t.tagName,
        lesson_id: t.lessonTags[0]?.lessonId ?? null,
        questionCount: t._count.questions,
        attempts,
        accuracy: attempts ? round2((agg.correct / attempts) * 100) : 0,
      };
    });

    const typeOf = (r) => canonicalTypeName(r.quiz?.quizType?.typeName);
    const pretests = completedResults.filter((r) => typeOf(r) === "PRETEST");
    const lessonPassRates = lessons.map((l) => {
      const posts = completedResults.filter((r) => typeOf(r) === "POSTTEST" && r.quiz?.lessonId === l.lessonId);
      const passedCount = posts.filter((r) => r.isPassed).length;
      return {
        lesson_id: l.lessonId,
        order_index: l.orderIndex,
        title: l.lessonName,
        posttest_attempts: posts.length,
        posttest_passed: passedCount,
        pass_rate: posts.length ? round2((passedCount / posts.length) * 100) : null,
      };
    });

    const correctSubs = submissionStats.find((s) => s.isPassed)?._count._all || 0;
    const allSubs = submissionStats.reduce((sum, s) => sum + s._count._all, 0);

    res.json({
      success: true,
      stats: {
        learners: students.length,
        activeLearners: studentRows.filter((s) => s.attempts > 0).length,
        lessons: totalLessons,
        questions: questionCount,
        tags: tags.length,
        avgAccuracy: allSubs ? round2((correctSubs / allSubs) * 100) : 0,
        totalAttempts: completedResults.length,
        avgPretestScore: pretests.length ? round2(pretests.reduce((s, r) => s + r.score, 0) / pretests.length) : null,
      },
      students: studentRows,
      tagStats,
      lessonPassRates,
      weakestTopics: tagStats
        .filter((t) => t.attempts > 0)
        .sort((a, b) => a.accuracy - b.accuracy)
        .slice(0, 5),
      recentActivity: completedResults.slice(0, 10).map((r) => ({
        result_id: r.resultId,
        user_name: r.user?.name || r.user?.username,
        quiz_type: typeOf(r),
        lesson_title: r.quiz?.lesson?.lessonName || null,
        score: round2(r.score),
        is_passed: r.isPassed,
        test_date: r.testDate,
      })),
    });
  })
);

/* ---------------------------------------------------------------- lessons */

const lessonInclude = {
  lessonTags: { include: { knowledgeTag: true } },
  subLessons: { orderBy: { orderIndex: "asc" } },
};

async function questionCountsByLesson() {
  const rows = await prisma.question.groupBy({ by: ["tagId"], _count: { _all: true } });
  const tagLessons = await prisma.lessonTag.findMany();
  const lessonOfTag = new Map(tagLessons.map((lt) => [lt.tagId, lt.lessonId]));
  const counts = new Map();
  for (const r of rows) {
    const lessonId = lessonOfTag.get(r.tagId);
    if (lessonId) counts.set(lessonId, (counts.get(lessonId) || 0) + r._count._all);
  }
  return counts;
}

function toAdminLesson(lesson, questionCount = 0) {
  return {
    id: lesson.lessonId,
    order_index: lesson.orderIndex,
    title: lesson.lessonName,
    description: lesson.description || "",
    is_published: true, // no publish flag in the schema: every lesson is visible
    topics: lesson.lessonTags.map((lt) => ({
      knowledge_tag_id: lt.tagId,
      knowledge_tag: { id: lt.tagId, tag_name: lt.knowledgeTag.tagName },
    })),
    contents: lesson.subLessons.map((s) => {
      const { body, code_snippet } = unpackContent(s.contentBody);
      return {
        id: s.subLessonId,
        order_index: s.orderIndex,
        title: s.subLessonName,
        body,
        code_snippet: code_snippet || "",
        content_type: s.contentType,
        content_url: s.contentUrl,
      };
    }),
    questionCount,
    _count: { questions: questionCount },
    created_at: lesson.createdAt,
    updated_at: lesson.updatedAt,
  };
}

function parseLessonTitle(body, required) {
  const title = str(body.title) || str(body.lessonName);
  if (!title) {
    if (required) throw new HttpError(400, "กรุณาระบุชื่อบทเรียน");
    return undefined;
  }
  if (title.length > 200) throw new HttpError(400, "ชื่อบทเรียนต้องยาวไม่เกิน 200 ตัวอักษร");
  return title;
}

function parseOrderIndex(body) {
  const raw = body.order_index ?? body.orderIndex;
  if (raw === undefined || raw === null || raw === "") return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 1000) throw new HttpError(400, "ลำดับบทต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป");
  return n;
}

function parseTagIds(body) {
  if (!hasKey(body, "tagIds")) return undefined;
  if (!Array.isArray(body.tagIds)) throw new HttpError(400, "tagIds ต้องเป็นรายการ");
  const ids = [...new Set(body.tagIds.map(Number))];
  if (ids.some((id) => !Number.isInteger(id) || id <= 0)) throw new HttpError(400, "รหัสหัวข้อไม่ถูกต้อง");
  return ids;
}

// Content blocks -> sub-lesson rows with orderIndex 1..n (empty blocks are skipped)
function parseContents(body) {
  if (!hasKey(body, "contents")) return undefined;
  if (!Array.isArray(body.contents)) throw new HttpError(400, "contents ต้องเป็นรายการ");
  const blocks = body.contents
    .map((c) => ({
      title: str(c?.title),
      body: typeof c?.body === "string" ? c.body : "",
      code: typeof c?.code_snippet === "string" ? c.code_snippet : "",
      contentUrl: str(c?.content_url) || null,
      contentType: str(c?.content_type) || null,
    }))
    .filter((c) => c.title || c.body.trim() || c.code.trim());
  return blocks.map((c, idx) => {
    if (!c.title) throw new HttpError(400, `กรุณาระบุหัวข้อของเนื้อหาส่วนที่ ${idx + 1}`);
    if (c.title.length > 200) throw new HttpError(400, `หัวข้อเนื้อหาส่วนที่ ${idx + 1} ยาวเกิน 200 ตัวอักษร`);
    if (c.contentUrl && c.contentUrl.length > 255) throw new HttpError(400, "ลิงก์เนื้อหายาวเกิน 255 ตัวอักษร");
    return {
      orderIndex: idx + 1,
      subLessonName: c.title,
      contentBody: packContent(c.body, c.code),
      contentUrl: c.contentUrl,
      contentType: c.contentType,
    };
  });
}

// A tag belongs to one lesson only: refuse tags already linked elsewhere
async function assertTagsFree(tx, tagIds, lessonId) {
  if (tagIds.length === 0) return;
  const tags = await tx.knowledgeTag.findMany({
    where: { tagId: { in: tagIds } },
    include: { lessonTags: { include: { lesson: true } } },
  });
  if (tags.length !== tagIds.length) throw new HttpError(404, "ไม่พบหัวข้อความรู้บางรายการ");
  const taken = tags.filter((t) => t.lessonTags[0] && t.lessonTags[0].lessonId !== lessonId);
  if (taken.length) {
    const list = taken.map((t) => `"${t.tagName}" (อยู่ใน ${t.lessonTags[0].lesson.lessonName})`).join(", ");
    throw new HttpError(409, `หัวข้อความรู้ต่อไปนี้ผูกกับบทเรียนอื่นอยู่แล้ว: ${list} — หนึ่งหัวข้อผูกได้กับบทเรียนเดียว`);
  }
}

router.get(
  "/lessons",
  handle(async (req, res) => {
    const [lessons, counts] = await Promise.all([
      prisma.lesson.findMany({ orderBy: { orderIndex: "asc" }, include: lessonInclude }),
      questionCountsByLesson(),
    ]);
    res.json({ success: true, lessons: lessons.map((l) => toAdminLesson(l, counts.get(l.lessonId) || 0)) });
  })
);

router.post(
  "/lessons",
  handle(async (req, res) => {
    const body = req.body || {};
    const lessonName = parseLessonTitle(body, true);
    const description = hasKey(body, "description") ? str(body.description) || null : null;
    const requestedOrder = parseOrderIndex(body);
    const tagIds = parseTagIds(body) || [];
    const subLessons = parseContents(body) || [];

    const lesson = await prisma.$transaction(async (tx) => {
      let orderIndex = requestedOrder;
      if (orderIndex === undefined) {
        const max = await tx.lesson.aggregate({ _max: { orderIndex: true } });
        orderIndex = (max._max.orderIndex || 0) + 1;
      } else if (await tx.lesson.findUnique({ where: { orderIndex } })) {
        throw new HttpError(409, `มีบทเรียนลำดับที่ ${orderIndex} อยู่แล้ว`);
      }
      await assertTagsFree(tx, tagIds, null);

      const created = await tx.lesson.create({ data: { lessonName, description, orderIndex } });
      if (tagIds.length) {
        await tx.lessonTag.createMany({ data: tagIds.map((tagId) => ({ lessonId: created.lessonId, tagId })) });
      }
      if (subLessons.length) {
        await tx.subLesson.createMany({ data: subLessons.map((s) => ({ ...s, lessonId: created.lessonId })) });
      }

      // Keep learner state consistent: every student gets a progress row for the new lesson.
      // It is unlocked only for students who already passed the lesson right before it.
      const previous = await tx.lesson.findFirst({
        where: { orderIndex: { lt: orderIndex } },
        orderBy: { orderIndex: "desc" },
      });
      const students = await tx.user.findMany({
        where: { role: { roleName: STUDENT_ROLE } },
        select: { userId: true, learningProgress: previous ? { where: { lessonId: previous.lessonId } } : false },
      });
      if (students.length) {
        await tx.learningProgress.createMany({
          data: students.map((s) => {
            const unlocked = !previous || !!s.learningProgress?.[0]?.isPassed;
            return {
              userId: s.userId,
              lessonId: created.lessonId,
              isUnlocked: unlocked,
              reason: unlocked ? "บทเรียนใหม่ เปิดให้เรียนต่อจากบทที่ผ่านแล้ว" : "รอผ่านบทก่อนหน้า",
            };
          }),
          skipDuplicates: true,
        });
      }
      return tx.lesson.findUnique({ where: { lessonId: created.lessonId }, include: lessonInclude });
    });

    res.status(201).json({ success: true, message: "สร้างบทเรียนเรียบร้อยแล้ว", lesson: toAdminLesson(lesson) });
  })
);

router.put(
  "/lessons/:id",
  handle(async (req, res) => {
    const lessonId = requireId(req.params.id, "รหัสบทเรียน");
    const body = req.body || {};
    const lessonName = parseLessonTitle(body, false);
    const description = hasKey(body, "description") ? str(body.description) || null : undefined;
    const orderIndex = parseOrderIndex(body);
    const tagIds = parseTagIds(body);
    const subLessons = parseContents(body);

    const lesson = await prisma.$transaction(async (tx) => {
      const current = await tx.lesson.findUnique({ where: { lessonId } });
      if (!current) throw new HttpError(404, "ไม่พบบทเรียน");

      // Reorder: swap with the lesson holding the target position (temporary negative value
      // keeps the unique order_index constraint satisfied during the swap)
      if (orderIndex !== undefined && orderIndex !== current.orderIndex) {
        const holder = await tx.lesson.findUnique({ where: { orderIndex } });
        if (holder) {
          await tx.lesson.update({ where: { lessonId }, data: { orderIndex: -lessonId } });
          await tx.lesson.update({ where: { lessonId: holder.lessonId }, data: { orderIndex: current.orderIndex } });
        }
        await tx.lesson.update({ where: { lessonId }, data: { orderIndex } });
      }

      await tx.lesson.update({
        where: { lessonId },
        data: {
          ...(lessonName !== undefined ? { lessonName } : {}),
          ...(description !== undefined ? { description } : {}),
        },
      });

      if (tagIds !== undefined) {
        await assertTagsFree(tx, tagIds, lessonId);
        await tx.lessonTag.deleteMany({ where: { lessonId, tagId: { notIn: tagIds } } });
        await tx.lessonTag.createMany({
          data: tagIds.map((tagId) => ({ lessonId, tagId })),
          skipDuplicates: true,
        });
      }

      if (subLessons !== undefined) {
        await tx.subLesson.deleteMany({ where: { lessonId } });
        if (subLessons.length) {
          await tx.subLesson.createMany({ data: subLessons.map((s) => ({ ...s, lessonId })) });
        }
      }

      return tx.lesson.findUnique({ where: { lessonId }, include: lessonInclude });
    });

    res.json({ success: true, message: "บันทึกบทเรียนเรียบร้อยแล้ว", lesson: toAdminLesson(lesson) });
  })
);

router.delete(
  "/lessons/:id",
  handle(async (req, res) => {
    const lessonId = requireId(req.params.id, "รหัสบทเรียน");

    await prisma.$transaction(async (tx) => {
      const lesson = await tx.lesson.findUnique({ where: { lessonId } });
      if (!lesson) throw new HttpError(404, "ไม่พบบทเรียน");

      const completed = await tx.result.count({ where: { status: "COMPLETED", quiz: { lessonId } } });
      if (completed > 0) {
        throw new HttpError(
          409,
          `ไม่สามารถลบบทเรียนนี้ได้ เพราะมีผลการทำแบบทดสอบที่ส่งแล้ว ${completed} รายการ (ลบแล้วประวัติคะแนนของผู้เรียนจะหายไป)`
        );
      }

      // Quizzes of this lesson would otherwise lose their lesson (SetNull) and look like a pre-test
      const quizzes = await tx.quiz.findMany({ where: { lessonId }, select: { quizId: true } });
      const quizIds = quizzes.map((q) => q.quizId);
      if (quizIds.length) {
        await tx.result.deleteMany({ where: { quizId: { in: quizIds }, status: "IN_PROGRESS" } });
        await tx.question.updateMany({ where: { quizId: { in: quizIds } }, data: { quizId: null } });
        await tx.quiz.deleteMany({ where: { quizId: { in: quizIds } } });
      }
      // lesson_tag, sub_lesson and learning_progress rows cascade; learning_path.starting_lesson_id is set null
      await tx.lesson.delete({ where: { lessonId } });
    });

    res.json({ success: true, message: "ลบบทเรียนเรียบร้อยแล้ว" });
  })
);

/* ---------------------------------------------------------------- tags */

function toAdminTag(tag) {
  const lesson = tag.lessonTags?.[0]?.lesson || null;
  return {
    id: tag.tagId,
    tag_name: tag.tagName,
    description: lesson ? lesson.lessonName : "",
    lesson_id: lesson?.lessonId ?? null,
    lesson_title: lesson?.lessonName ?? null,
    questionCount: tag._count?.questions ?? 0,
  };
}

const tagInclude = { lessonTags: { include: { lesson: true } }, _count: { select: { questions: true } } };

function parseTagName(body, required) {
  const name = str(body.tag_name) || str(body.tagName);
  if (!name) {
    if (required) throw new HttpError(400, "กรุณาระบุชื่อหัวข้อความรู้");
    return undefined;
  }
  if (name.length > 100) throw new HttpError(400, "ชื่อหัวข้อความรู้ต้องยาวไม่เกิน 100 ตัวอักษร");
  return name;
}

// undefined = not given, null = unlink
function parseLessonLink(body) {
  if (!hasKey(body, "lessonId", "lesson_id")) return undefined;
  const raw = body.lessonId ?? body.lesson_id;
  if (raw === null || raw === "") return null;
  return requireId(raw, "รหัสบทเรียน");
}

async function assertTagNameFree(tx, tagName, exceptTagId = null) {
  const existing = await tx.knowledgeTag.findFirst({
    where: { tagName: { equals: tagName, mode: "insensitive" }, ...(exceptTagId ? { NOT: { tagId: exceptTagId } } : {}) },
  });
  if (existing) throw new HttpError(409, `มีหัวข้อความรู้ชื่อ "${existing.tagName}" อยู่แล้ว`);
}

async function linkTagToLesson(tx, tagId, lessonId) {
  if (lessonId === undefined) return;
  await tx.lessonTag.deleteMany({ where: { tagId } });
  if (lessonId === null) return;
  const lesson = await tx.lesson.findUnique({ where: { lessonId } });
  if (!lesson) throw new HttpError(404, "ไม่พบบทเรียน");
  await tx.lessonTag.create({ data: { lessonId, tagId } });
}

router.get(
  "/tags",
  handle(async (req, res) => {
    const tags = await prisma.knowledgeTag.findMany({ orderBy: { tagId: "asc" }, include: tagInclude });
    res.json({ success: true, tags: tags.map(toAdminTag) });
  })
);

router.post(
  "/tags",
  handle(async (req, res) => {
    const body = req.body || {};
    const tagName = parseTagName(body, true);
    const lessonId = parseLessonLink(body);

    const tag = await prisma.$transaction(async (tx) => {
      await assertTagNameFree(tx, tagName);
      const created = await tx.knowledgeTag.create({ data: { tagName } });
      await linkTagToLesson(tx, created.tagId, lessonId);
      return tx.knowledgeTag.findUnique({ where: { tagId: created.tagId }, include: tagInclude });
    });
    res.status(201).json({ success: true, message: "เพิ่มหัวข้อความรู้เรียบร้อยแล้ว", tag: toAdminTag(tag) });
  })
);

router.put(
  "/tags/:id",
  handle(async (req, res) => {
    const tagId = requireId(req.params.id, "รหัสหัวข้อความรู้");
    const body = req.body || {};
    const tagName = parseTagName(body, false);
    const lessonId = parseLessonLink(body);

    const tag = await prisma.$transaction(async (tx) => {
      const current = await tx.knowledgeTag.findUnique({ where: { tagId } });
      if (!current) throw new HttpError(404, "ไม่พบหัวข้อความรู้");
      if (tagName !== undefined && tagName !== current.tagName) {
        await assertTagNameFree(tx, tagName, tagId);
        await tx.knowledgeTag.update({ where: { tagId }, data: { tagName } });
      }
      await linkTagToLesson(tx, tagId, lessonId);
      return tx.knowledgeTag.findUnique({ where: { tagId }, include: tagInclude });
    });
    res.json({ success: true, message: "บันทึกหัวข้อความรู้เรียบร้อยแล้ว", tag: toAdminTag(tag) });
  })
);

router.delete(
  "/tags/:id",
  handle(async (req, res) => {
    const tagId = requireId(req.params.id, "รหัสหัวข้อความรู้");
    await prisma.$transaction(async (tx) => {
      const tag = await tx.knowledgeTag.findUnique({ where: { tagId }, include: tagInclude });
      if (!tag) throw new HttpError(404, "ไม่พบหัวข้อความรู้");
      if (tag._count.questions > 0) {
        throw new HttpError(409, `ไม่สามารถลบได้ เพราะมีข้อสอบ ${tag._count.questions} ข้อใช้หัวข้อนี้อยู่ กรุณาย้ายหรือลบข้อสอบก่อน`);
      }
      // lesson_tag, sub_lesson_tag and user_mastery rows of this tag cascade
      await tx.knowledgeTag.delete({ where: { tagId } });
    });
    res.json({ success: true, message: "ลบหัวข้อความรู้เรียบร้อยแล้ว" });
  })
);

/* ---------------------------------------------------------------- questions */

const questionInclude = {
  knowledgeTag: { include: { lessonTags: { include: { lesson: true } } } },
  level: true,
  _count: { select: { submissions: true, resultQuestions: true } },
};

function toAdminQuestion(q) {
  const lesson = q.knowledgeTag?.lessonTags?.[0]?.lesson || null;
  const choices = Array.isArray(q.questionData?.choices) ? q.questionData.choices : [];
  const correct = resolveCorrectKey(q);
  return {
    id: q.questionId,
    lesson_id: lesson?.lessonId ?? null,
    lesson: lesson ? { id: lesson.lessonId, title: lesson.lessonName } : null,
    chapterNo: lesson?.orderIndex ?? null,
    tag_id: q.tagId,
    tag_name: q.knowledgeTag?.tagName || "",
    tag_relations: q.knowledgeTag
      ? [{ knowledge_tag_id: q.tagId, knowledge_tag: { id: q.tagId, tag_name: q.knowledgeTag.tagName } }]
      : [],
    quiz_id: q.quizId,
    quiz_scope: "ALL", // the new schema picks questions by topic for every quiz type
    question_type: q.questionType,
    difficulty: q.level?.levelName || "MEDIUM",
    question_text: q.questionText,
    code_snippet: q.questionData?.codeSnippet || "",
    explanation: q.explanation || "",
    choices,
    correct_option: correct,
    options: choices.map((c, i) => ({
      option_key: OPTION_KEYS[i],
      option_text: String(c),
      is_correct: OPTION_KEYS[i] === correct,
    })),
    usage: { submissions: q._count?.submissions ?? 0, rounds: q._count?.resultQuestions ?? 0 },
    created_at: q.createdAt,
    updated_at: q.updatedAt,
  };
}

// Accepts the questions page payload {options:[{option_key, option_text, is_correct}]}
// and the dashboard payload {choices:[...], correctAnswer: letter | index | choice text}.
async function parseQuestionPayload(body, existing) {
  const data = {};

  const text = str(body.question_text) || str(body.questionText);
  if (text) data.questionText = text;
  else if (!existing) throw new HttpError(400, "กรุณาระบุโจทย์คำถาม");

  const type = str(body.question_type) || str(body.questionType);
  if (type && type !== "MULTIPLE_CHOICE") {
    throw new HttpError(400, "ขณะนี้รองรับเฉพาะคำถามแบบปรนัย (MULTIPLE_CHOICE)");
  }
  if (!existing) data.questionType = "MULTIPLE_CHOICE";

  let choices;
  let answerInput;
  if (Array.isArray(body.options)) {
    choices = body.options.map((o) => (typeof o?.option_text === "string" ? o.option_text.trim() : ""));
    const marked = body.options.findIndex((o) => o?.is_correct === true);
    if (marked >= 0) answerInput = OPTION_KEYS[marked];
  } else if (Array.isArray(body.choices)) {
    choices = body.choices.map((c) => (typeof c === "string" ? c.trim() : String(c ?? "").trim()));
  }
  if (hasKey(body, "correctAnswer", "correct_option") && answerInput === undefined) {
    answerInput = body.correctAnswer ?? body.correct_option;
  }

  const prevData = existing?.questionData && typeof existing.questionData === "object" ? existing.questionData : {};
  const questionData = { ...prevData };
  let dataChanged = false;

  if (choices !== undefined) {
    // drop empty / "-" placeholder choices at the end (the dashboard form pads to 4 with "-")
    while (choices.length && (choices[choices.length - 1] === "" || choices[choices.length - 1] === "-")) choices.pop();
    if (choices.length < 2) throw new HttpError(400, "ต้องมีตัวเลือกอย่างน้อย 2 ตัวเลือก");
    if (choices.length > MAX_CHOICES) throw new HttpError(400, `มีตัวเลือกได้ไม่เกิน ${MAX_CHOICES} ตัวเลือก`);
    if (choices.some((c) => !c)) throw new HttpError(400, "ตัวเลือกต้องไม่เว้นว่างระหว่างกลาง");
    if (new Set(choices).size !== choices.length) throw new HttpError(400, "ตัวเลือกต้องไม่ซ้ำกัน");
    questionData.choices = choices;
    dataChanged = true;
  } else if (!existing) {
    throw new HttpError(400, "กรุณาระบุตัวเลือกคำตอบ");
  }

  if (answerInput !== undefined || choices !== undefined) {
    const input = answerInput !== undefined ? answerInput : existing?.correctAnswer;
    const key = resolveCorrectKey({ questionData, correctAnswer: input && typeof input === "object" ? input : { answer: input } });
    if (!key) throw new HttpError(400, "กรุณาระบุคำตอบที่ถูกต้องให้ตรงกับตัวเลือกที่มี");
    data.correctAnswer = { answer: key };
  }

  if (hasKey(body, "code_snippet", "codeSnippet")) {
    const code = typeof (body.code_snippet ?? body.codeSnippet) === "string" ? (body.code_snippet ?? body.codeSnippet).replace(/\s+$/, "") : "";
    if (code) questionData.codeSnippet = code;
    else delete questionData.codeSnippet;
    dataChanged = true;
  }
  if (dataChanged) data.questionData = questionData;

  if (hasKey(body, "explanation")) data.explanation = str(body.explanation) || null;

  const tagRaw = body.tagId ?? body.tag_id ?? (Array.isArray(body.tagIds) ? body.tagIds[0] : undefined);
  if (tagRaw !== undefined && tagRaw !== null && tagRaw !== "") {
    const tagId = requireId(tagRaw, "รหัสหัวข้อความรู้");
    if (!(await prisma.knowledgeTag.findUnique({ where: { tagId } }))) throw new HttpError(404, "ไม่พบหัวข้อความรู้");
    data.tagId = tagId;
  } else if (!existing) {
    throw new HttpError(400, "กรุณาเลือกหัวข้อความรู้ (Knowledge Tag)");
  }

  const levelRaw = str(body.difficulty) || str(body.levelName);
  if (levelRaw || !existing) {
    const levelName = (levelRaw || "MEDIUM").toUpperCase();
    if (!LEVELS.includes(levelName)) throw new HttpError(400, "ระดับความยากต้องเป็น EASY, MEDIUM หรือ HARD");
    const level = await prisma.difficultyLevel.upsert({
      where: { levelName },
      update: {},
      create: { levelName },
    });
    data.levelId = level.levelId;
  }

  if (hasKey(body, "quizId", "quiz_id")) {
    const raw = body.quizId ?? body.quiz_id;
    if (raw === null || raw === "") data.quizId = null;
    else {
      const quizId = requireId(raw, "รหัสแบบทดสอบ");
      if (!(await prisma.quiz.findUnique({ where: { quizId } }))) throw new HttpError(404, "ไม่พบแบบทดสอบ");
      data.quizId = quizId;
    }
  } else if (!existing && data.tagId) {
    // default: the exercise quiz of the tag's lesson, like the imported questions
    const lt = await prisma.lessonTag.findUnique({ where: { tagId: data.tagId } });
    if (lt) {
      const quiz = await prisma.quiz.findFirst({
        where: { lessonId: lt.lessonId, quizType: { typeName: { in: QUIZ_TYPES.EXERCISE } } },
        orderBy: { quizId: "asc" },
      });
      if (quiz) data.quizId = quiz.quizId;
    }
  }

  return data;
}

router.get(
  "/questions",
  handle(async (req, res) => {
    const { search, difficulty } = req.query;
    const where = {};
    if (req.query.tagId) where.tagId = requireId(req.query.tagId, "รหัสหัวข้อความรู้");
    if (req.query.lessonId) {
      const lessonId = requireId(req.query.lessonId, "รหัสบทเรียน");
      const tagIds = (await prisma.lessonTag.findMany({ where: { lessonId } })).map((lt) => lt.tagId);
      where.AND = [{ tagId: { in: tagIds } }];
    }
    if (difficulty) where.level = { levelName: String(difficulty).toUpperCase() };
    if (search) where.questionText = { contains: String(search), mode: "insensitive" };

    const questions = await prisma.question.findMany({ where, include: questionInclude, orderBy: { questionId: "asc" } });
    res.json({ success: true, questions: questions.map(toAdminQuestion) });
  })
);

router.post(
  "/questions",
  handle(async (req, res) => {
    const data = await parseQuestionPayload(req.body || {}, null);
    const created = await prisma.question.create({ data, include: questionInclude });
    res.status(201).json({ success: true, message: "เพิ่มข้อสอบเรียบร้อยแล้ว", question: toAdminQuestion(created) });
  })
);

router.put(
  "/questions/:id",
  handle(async (req, res) => {
    const questionId = requireId(req.params.id, "รหัสคำถาม");
    const existing = await prisma.question.findUnique({ where: { questionId } });
    if (!existing) throw new HttpError(404, "ไม่พบคำถาม");
    const data = await parseQuestionPayload(req.body || {}, existing);
    const updated = await prisma.question.update({ where: { questionId }, data, include: questionInclude });
    res.json({ success: true, message: "บันทึกข้อสอบเรียบร้อยแล้ว", question: toAdminQuestion(updated) });
  })
);

router.delete(
  "/questions/:id",
  handle(async (req, res) => {
    const questionId = requireId(req.params.id, "รหัสคำถาม");
    const q = await prisma.question.findUnique({ where: { questionId }, include: questionInclude });
    if (!q) throw new HttpError(404, "ไม่พบคำถาม");
    const { submissions, resultQuestions } = q._count;
    if (submissions > 0 || resultQuestions > 0) {
      throw new HttpError(
        409,
        `ไม่สามารถลบข้อสอบนี้ได้ เพราะผู้เรียนเคยทำแล้ว (คำตอบ ${submissions} รายการ, อยู่ในรอบสอบ ${resultQuestions} รอบ) การลบจะทำให้ประวัติคะแนนเปลี่ยน`
      );
    }
    await prisma.question.delete({ where: { questionId } });
    res.json({ success: true, message: "ลบข้อสอบเรียบร้อยแล้ว" });
  })
);

module.exports = router;
