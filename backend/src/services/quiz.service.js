const { prisma } = require("../db");

// Pre-test and the course Post-test take this many questions from every chapter (4 x 10 = 40)
const COURSE_TEST_PER_LESSON = 10;

const OPTION_KEYS = ["A", "B", "C", "D", "E", "F", "G", "H"];

// Quiz type names (canonical name -> accepted type_name values).
// The legacy PRACTICE type was renamed to EXERCISE by prisma/data-fixes/20261213_cleanup.sql.
const QUIZ_TYPES = {
  PRETEST: ["PRETEST"],
  EXERCISE: ["EXERCISE"],
  POSTTEST: ["POSTTEST"],
  BANK: ["BANK"],
  // Course-wide Post-test after the last chapter: same layout as the Pre-test (10 per chapter),
  // used to compare with the Pre-test when evaluating the system.
  FINAL: ["FINAL"],
};

/* ------------------------------------------------------------ pure helpers */

function getChoices(question) {
  const choices = question?.questionData?.choices;
  return Array.isArray(choices) ? choices : [];
}

function choiceText(choice) {
  if (choice === null || choice === undefined) return "";
  if (typeof choice === "object") return String(choice.option_text ?? choice.text ?? choice.label ?? "");
  return String(choice);
}

/**
 * Normalizes Question.correctAnswer to an option key ('A', 'B', ...).
 * Accepts {answer: ...} or a bare value, where the value is a letter ("b"),
 * a 0-based index (1 or "1"), or the text of one of the choices.
 * Returns null when it cannot be resolved.
 */
function resolveCorrectKey(question) {
  const choices = getChoices(question);
  const keys = OPTION_KEYS.slice(0, choices.length);
  let raw = question?.correctAnswer;
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    raw = raw.answer ?? raw.key ?? raw.index ?? raw.value;
  }
  if (raw === null || raw === undefined) return null;

  // 1) exact choice text wins (a choice could itself be "A" or "1")
  const text = String(raw).trim();
  const byText = choices.findIndex((c) => choiceText(c).trim() === text);
  if (byText >= 0) return keys[byText];

  // 2) a letter
  const upper = text.toUpperCase();
  if (/^[A-Z]$/.test(upper) && keys.includes(upper)) return upper;

  // 3) a 0-based index
  if (/^\d+$/.test(text)) {
    const idx = Number(text);
    if (idx >= 0 && idx < keys.length) return keys[idx];
  }

  // 4) case/whitespace-insensitive text match
  const norm = (s) => s.replace(/\s+/g, " ").trim().toLowerCase();
  const byLooseText = choices.findIndex((c) => norm(choiceText(c)) === norm(text));
  return byLooseText >= 0 ? keys[byLooseText] : null;
}

function formatOptions(question) {
  return getChoices(question).map((c, idx) => ({ option_key: OPTION_KEYS[idx], option_text: choiceText(c) }));
}

function isValidOptionKey(question, key) {
  if (typeof key !== "string") return false;
  return OPTION_KEYS.slice(0, getChoices(question).length).includes(key.toUpperCase());
}

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

/* ------------------------------------------------------------ db helpers */

const typeIdCache = new Map();

// Finds a quiz type by canonical name (or its legacy alias); creates the canonical row if missing.
async function getQuizTypeIds(canonical) {
  if (typeIdCache.has(canonical)) return typeIdCache.get(canonical);
  const names = QUIZ_TYPES[canonical];
  if (!names) throw new Error(`Unknown quiz type ${canonical}`);

  if (typeIdCache.size === 0) {
    // First use: make sure every canonical type row exists (PRETEST, EXERCISE, POSTTEST, BANK)
    await prisma.quizType.createMany({
      data: Object.keys(QUIZ_TYPES).map((typeName) => ({ typeName })),
      skipDuplicates: true,
    });
  }
  const own = await prisma.quizType.findUniqueOrThrow({ where: { typeName: canonical } });
  const aliases = await prisma.quizType.findMany({
    where: { typeName: { in: names.filter((n) => n !== canonical) } },
  });
  // canonical id first: new quizzes are created with it
  const ids = [own.typeId, ...aliases.map((r) => r.typeId)];
  typeIdCache.set(canonical, ids);
  return ids;
}

function canonicalTypeName(typeName) {
  for (const [canonical, names] of Object.entries(QUIZ_TYPES)) {
    if (names.includes(typeName)) return canonical;
  }
  return typeName || null;
}

// Finds or creates the quiz for (type, lesson). lessonId null = pre-test over all lessons.
async function getOrCreateQuiz(canonical, lessonId = null) {
  const typeIds = await getQuizTypeIds(canonical);
  const existing = await prisma.quiz.findFirst({
    where: { typeId: { in: typeIds }, lessonId },
    orderBy: { quizId: "asc" },
    include: { quizType: true, lesson: true },
  });
  if (existing) return existing;

  let quizName = canonical === "FINAL" ? "แบบทดสอบหลังเรียน (Post-test)" : "แบบทดสอบก่อนเรียน (Pre-test)";
  if (lessonId) {
    const lesson = await prisma.lesson.findUnique({ where: { lessonId } });
    const label = canonical === "POSTTEST" ? "แบบทดสอบท้ายบท (Quiz)" : "แบบฝึกหัด";
    quizName = `${label} บทที่ ${lesson?.orderIndex ?? lessonId}`;
  }
  const totalQuestion = canonical === "PRETEST" || canonical === "FINAL" ? COURSE_TEST_PER_LESSON * 4 : undefined;
  return prisma.quiz.create({
    data: { typeId: typeIds[0], lessonId, quizName, ...(totalQuestion ? { totalQuestion } : {}) },
    include: { quizType: true, lesson: true },
  });
}

module.exports = {
  COURSE_TEST_PER_LESSON,
  OPTION_KEYS,
  QUIZ_TYPES,
  getChoices,
  resolveCorrectKey,
  formatOptions,
  isValidOptionKey,
  shuffle,
  round2,
  getQuizTypeIds,
  canonicalTypeName,
  getOrCreateQuiz,
};
