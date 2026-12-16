// CodeBloom seed for the 18-table schema.
// Idempotent: it only creates rows that are missing and never updates or deletes existing ones,
// so it is safe to run against a database that already has data (run it twice: nothing changes).
//
//   npm run db:seed                       (everything)
//   node prisma/seed-40-questions.js      (content only: lessons, tags, quizzes, questions)
//
// Dev account passwords come from SEED_ADMIN_PASSWORD / SEED_STUDENT_PASSWORD (defaults below are
// the current development passwords). Existing accounts keep their password.
const path = require("path");
const bcrypt = require("bcryptjs");
const { prisma } = require("../src/db");
const { resolveCorrectKey } = require("../src/services/quiz.service");
const { ensureInitialLearnerState } = require("../src/services/adaptive.service");

const content = require(path.join(__dirname, "seed-data", "content.json"));

const ROLES = ["STUDENT", "ADMIN"];
const LEVELS = ["EASY", "MEDIUM", "HARD"];
const QUIZ_TYPES = ["PRETEST", "EXERCISE", "POSTTEST", "BANK"];

const ACCOUNTS = [
  {
    username: "admin",
    name: "ผู้สอน / ผู้ดูแลระบบ",
    email: "admin@codebloom.local",
    role: "ADMIN",
    password: process.env.SEED_ADMIN_PASSWORD || "admin1234",
  },
  {
    username: "student01",
    name: "นักศึกษาทดสอบ 01",
    email: "student01@codebloom.local",
    role: "STUDENT",
    password: process.env.SEED_STUDENT_PASSWORD || "123456",
  },
];

function counter() {
  const c = { created: 0, existing: 0 };
  return {
    c,
    hit: (created) => (created ? c.created++ : c.existing++),
    toString: () => `${c.created} created, ${c.existing} already there`,
  };
}

async function seedReferenceData() {
  for (const roleName of ROLES) {
    await prisma.role.upsert({ where: { roleName }, update: {}, create: { roleName } });
  }
  for (const levelName of LEVELS) {
    await prisma.difficultyLevel.upsert({ where: { levelName }, update: {}, create: { levelName } });
  }
  for (const typeName of QUIZ_TYPES) {
    await prisma.quizType.upsert({ where: { typeName }, update: {}, create: { typeName } });
  }
  console.log(`reference data: roles ${ROLES.join("/")}, levels ${LEVELS.join("/")}, quiz types ${QUIZ_TYPES.join("/")}`);
}

async function seedAccounts() {
  const n = counter();
  const createdStudents = [];
  for (const a of ACCOUNTS) {
    const existing = await prisma.user.findFirst({ where: { OR: [{ username: a.username }, { email: a.email }] } });
    if (existing) {
      n.hit(false);
      continue;
    }
    const role = await prisma.role.findUniqueOrThrow({ where: { roleName: a.role } });
    const user = await prisma.user.create({
      data: {
        username: a.username,
        name: a.name,
        email: a.email,
        roleId: role.roleId,
        passwordHash: await bcrypt.hash(a.password, 10),
      },
    });
    n.hit(true);
    if (a.role === "STUDENT") createdStudents.push(user.userId);
  }
  console.log(`accounts: ${n}`);
  return createdStudents;
}

async function seedContent() {
  // Lessons (matched by orderIndex) and their sub-lessons (matched by lesson + orderIndex)
  const lessonN = counter();
  const subN = counter();
  const lessonIdByOrder = new Map();
  for (const l of content.lessons) {
    let lesson = await prisma.lesson.findUnique({ where: { orderIndex: l.orderIndex } });
    lessonN.hit(!lesson);
    if (!lesson) {
      lesson = await prisma.lesson.create({
        data: { orderIndex: l.orderIndex, lessonName: l.lessonName, description: l.description },
      });
    }
    lessonIdByOrder.set(l.orderIndex, lesson.lessonId);

    for (const s of l.subLessons || []) {
      const key = { lessonId_orderIndex: { lessonId: lesson.lessonId, orderIndex: s.orderIndex } };
      const exists = await prisma.subLesson.findUnique({ where: key });
      subN.hit(!exists);
      if (!exists) await prisma.subLesson.create({ data: { ...s, lessonId: lesson.lessonId } });
    }
  }

  // Tags (matched by tagName) and their lesson link (only when the tag has no lesson yet)
  const tagN = counter();
  const linkN = counter();
  const tagIdByName = new Map();
  for (const t of content.tags) {
    let tag = await prisma.knowledgeTag.findUnique({ where: { tagName: t.tagName } });
    tagN.hit(!tag);
    if (!tag) tag = await prisma.knowledgeTag.create({ data: { tagName: t.tagName } });
    tagIdByName.set(t.tagName, tag.tagId);

    const lessonId = lessonIdByOrder.get(t.lessonOrderIndex);
    if (lessonId) {
      const link = await prisma.lessonTag.findUnique({ where: { tagId: tag.tagId } });
      linkN.hit(!link);
      if (!link) await prisma.lessonTag.create({ data: { lessonId, tagId: tag.tagId } });
    }
  }

  // Quizzes: one pre-test (no lesson) and one exercise quiz per lesson
  const types = Object.fromEntries(
    (await prisma.quizType.findMany()).map((t) => [t.typeName, t.typeId])
  );
  const quizN = counter();
  const pretest = await prisma.quiz.findFirst({ where: { typeId: types.PRETEST, lessonId: null } });
  quizN.hit(!pretest);
  if (!pretest) {
    await prisma.quiz.create({ data: { typeId: types.PRETEST, lessonId: null, quizName: "แบบทดสอบก่อนเรียน (Pre-test)" } });
  }
  const exerciseQuizByLesson = new Map();
  for (const [orderIndex, lessonId] of lessonIdByOrder) {
    let quiz = await prisma.quiz.findFirst({ where: { typeId: types.EXERCISE, lessonId }, orderBy: { quizId: "asc" } });
    quizN.hit(!quiz);
    if (!quiz) {
      quiz = await prisma.quiz.create({ data: { typeId: types.EXERCISE, lessonId, quizName: `แบบฝึกหัด บทที่ ${orderIndex}` } });
    }
    exerciseQuizByLesson.set(lessonId, quiz.quizId);
  }

  // Questions (matched by questionData.legacyQuestionId)
  const levels = Object.fromEntries(
    (await prisma.difficultyLevel.findMany()).map((l) => [l.levelName, l.levelId])
  );
  const lessonOfTag = new Map(
    (await prisma.lessonTag.findMany()).map((lt) => [lt.tagId, lt.lessonId])
  );
  const qN = counter();
  for (const q of content.questions) {
    const exists = await prisma.question.findFirst({
      where: { questionData: { path: ["legacyQuestionId"], equals: q.legacyQuestionId } },
      select: { questionId: true },
    });
    qN.hit(!exists);
    if (exists) continue;

    const questionData = { choices: q.choices, legacyQuestionId: q.legacyQuestionId };
    const correctAnswer = { answer: q.answer };
    if (!resolveCorrectKey({ questionData, correctAnswer })) {
      throw new Error(`Seed question ${q.legacyQuestionId}: answer "${q.answer}" does not match its choices`);
    }
    const tagId = tagIdByName.get(q.tagName) ?? null;
    await prisma.question.create({
      data: {
        questionText: q.questionText,
        questionType: "MULTIPLE_CHOICE",
        questionData,
        correctAnswer,
        explanation: q.explanation,
        tagId,
        levelId: levels[q.level] ?? levels.MEDIUM,
        quizId: tagId ? exerciseQuizByLesson.get(lessonOfTag.get(tagId)) ?? null : null,
      },
    });
  }

  console.log(`lessons: ${lessonN}; sub-lessons: ${subN}`);
  console.log(`tags: ${tagN}; lesson links: ${linkN}`);
  console.log(`quizzes: ${quizN}`);
  console.log(`questions: ${qN}`);
}

async function main({ contentOnly = false } = {}) {
  await seedReferenceData();
  const createdStudents = contentOnly ? [] : await seedAccounts();
  await seedContent();
  // progress rows only for students created by this run (lessons must exist first)
  for (const userId of createdStudents) await ensureInitialLearnerState(userId);
}

module.exports = { main, seedReferenceData, seedAccounts, seedContent };

if (require.main === module) {
  main()
    .then(() => console.log("seed finished"))
    .catch((err) => {
      console.error("seed failed:", err);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
