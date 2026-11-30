const express = require("express");
const router = express.Router();
const prisma = require("../config/prisma");
const { verifyToken } = require("../middlewares/authMiddleware");

const quizSessions = new Map();
let nextSessionId = 1;

// Per-user progress & attempt store (supplements Prisma LearningProgress)
const userSubRead = new Map();     // userId -> Set(subId)
const userExerciseDone = new Map(); // userId -> Set(lessonId)
const userSolvedQuestions = new Map(); // userId -> Set(questionId)
const userPretestBreakdown = new Map(); // userId -> { hasPretest, latestPretest }

const SUB_LESSONS_BY_CHAPTER = {
  1: [
    {
      id: "1-1",
      title: "รู้จักกับ OOP และหลักการ 4 ประการ",
      type: "บทเรียน",
      duration: "15 นาที",
      summary: "ทำความเข้าใจแนวคิดพื้นฐานของการเขียนโปรแกรมเชิงวัตถุและหลักการสำคัญ 4 ประการ",
      body: 'การเขียนโปรแกรมเชิงวัตถุ (OOP) คือรูปแบบการเขียนโปรแกรมที่จัดระเบียบโค้ดโดยใช้ "วัตถุ" (Objects) ซึ่งรวมข้อมูล (Attribute) และพฤติกรรม (Method) ไว้ด้วยกัน\n\nแนวคิดหลัก 4 ประการ:\n1. Encapsulation - การห่อหุ้มข้อมูล\n2. Inheritance - การสืบทอดคุณสมบัติ\n3. Polymorphism - การมีหลายรูปแบบ\n4. Abstraction - การซ่อนรายละเอียดที่ไม่จำเป็น',
      code_snippet: 'public class Car {\n    private String brand;\n    private String model;\n\n    public Car(String brand, String model) {\n        this.brand = brand;\n        this.model = model;\n    }\n\n    public void start() {\n        System.out.println("รถ " + brand + " " + model + " กำลังสตาร์ท");\n    }\n}',
    },
    {
      id: "1-2",
      title: "Class และ Object ใน Java",
      type: "บทเรียน",
      duration: "20 นาที",
      summary: "เรียนรู้การสร้างแม่แบบ Class และการสร้าง Object Instance ด้วยคำสั่ง new",
      body: "Class เปรียบเสมือนแบบพิมพ์เขียว (Blueprint) ส่วน Object คือสิ่งที่ถูกสร้างขึ้นจริงในหน่วยความจำด้วยคำสั่ง new โดยแต่ละ Object มีข้อมูลของตนเองแยกอิสระต่อกัน",
      code_snippet: 'Car c1 = new Car("Toyota", "Yaris");\nCar c2 = new Car("Honda", "Civic");\nc1.start();\nc2.start();',
    },
  ],
  2: [
    {
      id: "2-1",
      title: "Data Hiding และ Access Modifiers",
      type: "บทเรียน",
      duration: "15 นาที",
      summary: "ควบคุมสิทธิ์การเข้าถึงตัวแปรและเมธอดด้วย private, protected และ public",
      body: "Encapsulation ช่วยปกป้องข้อมูลภายในคลาสไม่ให้ถูกแก้ไขโดยตรงจากภายนอก โดยประกาศตัวแปรเป็น private และสร้างเมธอด public Getter / Setter เพื่อตรวจสอบความถูกต้องของข้อมูลก่อนบันทึก",
      code_snippet: "public class BankAccount {\n    private double balance;\n\n    public void deposit(double amount) {\n        if (amount > 0) this.balance += amount;\n    }\n    public double getBalance() {\n        return this.balance;\n    }\n}",
    },
  ],
  3: [
    {
      id: "3-1",
      title: "การใช้ extends, super และ @Override",
      type: "บทเรียน",
      duration: "20 นาที",
      summary: "แนวคิดการสืบทอดคุณสมบัติจาก Parent Class สู่ Child Class (Is-A Relationship)",
      body: "ในภาษา Java คลาสลูกสามารถสืบทอดจากคลาสแม่ได้ 1 คลาสด้วยคีย์เวิร์ด extends และสามารถเรียก Constructor ของคลาสแม่ผ่าน super() รวมถึงเขียนทับการทำงานของเมธอดแม่ได้ด้วย @Override",
      code_snippet: 'public class Animal {\n    public void speak() { System.out.println("Animal sound"); }\n}\npublic class Dog extends Animal {\n    @Override\n    public void speak() { System.out.println("Woof!"); }\n}',
    },
  ],
  4: [
    {
      id: "4-1",
      title: "Polymorphism, Abstract Class และ Interface",
      type: "บทเรียน",
      duration: "20 นาที",
      summary: "เข้าใจ Dynamic Binding และการออกแบบระบบด้วย Abstract Class และ Interface",
      body: "Polymorphism ทำให้ตัวแปรชนิด Superclass สามารถอ้างอิง Object ของ Subclass ได้ และทำงานตามชนิด Object จริงขณะรัน ส่วน Interface ใช้กำหนดสัญญาพฤติกรรมด้วยคีย์เวิร์ด implements",
      code_snippet: "public interface Payable { void pay(double amount); }\npublic abstract class Shape { public abstract double getArea(); }\n\nAnimal pet = new Dog();\npet.speak(); // เรียก method ของ Dog",
    },
  ],
};

const CHAPTER_SUBTITLES = {
  1: "Concept of OOP",
  2: "Encapsulation & Access Modifiers",
  3: "Inheritance & Method Overriding",
  4: "Polymorphism, Abstract Class & Interface",
};

function difficultyLabel(diff) {
  if (diff === 1) return "EASY";
  if (diff === 2) return "MEDIUM";
  return "HARD";
}

function formatChoicesToOptions(choices) {
  const keys = ["A", "B", "C", "D"];
  if (Array.isArray(choices)) {
    return choices.map((text, idx) => ({
      option_key: keys[idx] || String(idx + 1),
      option_text: typeof text === "string" ? text : (text.option_text || text.text || JSON.stringify(text)),
    }));
  }
  return [];
}

function resolveCorrectKey(q) {
  const keys = ["A", "B", "C", "D"];
  if (Array.isArray(q.choices)) {
    const idx = q.choices.findIndex((c) => String(c).trim() === String(q.correctAnswer).trim());
    if (idx >= 0) return keys[idx] || "A";
  }
  if (keys.includes(String(q.correctAnswer).toUpperCase())) {
    return String(q.correctAnswer).toUpperCase();
  }
  return "A";
}

async function buildModulesAndProgress(userId) {
  const [modules, progressList] = await Promise.all([
    prisma.module.findMany({
      orderBy: { chapterNo: "asc" },
      include: {
        concepts: {
          include: {
            correctiveMaterials: true,
            questions: true,
          },
        },
      },
    }),
    prisma.learningProgress.findMany({
      where: { userId },
    }),
  ]);

  const progressMap = new Map(progressList.map((p) => [p.moduleId, p]));
  const readSet = userSubRead.get(userId) || new Set();
  const exSet = userExerciseDone.get(userId) || new Set();

  return modules.map((m, idx) => {
    const prog = progressMap.get(m.id);
    const prevModule = idx > 0 ? modules[idx - 1] : null;
    const prevProg = prevModule ? progressMap.get(prevModule.id) : null;

    let status = "LOCKED";
    if (prog?.isMastered) {
      status = "COMPLETED";
    } else if (idx === 0 || (prevProg && prevProg.isMastered) || prog) {
      status = prog && prog.attemptCount > 0 ? "IN_PROGRESS" : "UNLOCKED";
    }

    const subLessons = (SUB_LESSONS_BY_CHAPTER[m.chapterNo] || []).map((s) => ({
      ...s,
      completed: readSet.has(s.id) || status === "COMPLETED",
    }));

    const readingDone = subLessons.length === 0 || subLessons.every((s) => s.completed);
    const exerciseDone = exSet.has(m.id) || status === "COMPLETED";

    return {
      module: m,
      progress: prog || null,
      status,
      subLessons,
      readingDone,
      exerciseDone,
      posttestPassed: status === "COMPLETED",
    };
  });
}

// ── LEARNER ENDPOINTS (/api/learner/...) ──
router.use("/learner", verifyToken);

router.get("/learner/dashboard", async (req, res) => {
  try {
    const userId = req.user.id;
    const items = await buildModulesAndProgress(userId);
    const concepts = await prisma.concept.findMany({ include: { module: true } });
    const progressList = await prisma.learningProgress.findMany({
      where: { userId },
      include: { module: true },
    });

    const completedCount = items.filter((i) => i.status === "COMPLETED").length;
    const unlockedCount = items.filter((i) => i.status === "UNLOCKED" || i.status === "IN_PROGRESS").length;
    const lockedCount = items.filter((i) => i.status === "LOCKED").length;
    const overallProgressPercent = items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;

    const knowledgeAll = concepts.map((c) => {
      const prog = progressList.find((p) => p.moduleId === c.moduleId);
      const level = prog && prog.attemptCount > 0 ? Math.round(prog.postScore || prog.activityAvg) : null;
      return {
        knowledge_tag_id: c.id,
        tag_name: c.name,
        description: `${c.module.title} (${c.code})`,
        lesson_id: c.moduleId,
        knowledge_level: level,
        correct_attempts: prog ? Math.round(((level || 0) / 100) * prog.attemptCount) : 0,
        total_attempts: prog ? prog.attemptCount : 0,
        status: level === null ? "ยังไม่มีข้อมูล" : level >= 80 ? "ผ่านเกณฑ์" : "ควรทบทวน",
      };
    });

    const weakTopics = knowledgeAll.filter((k) => k.knowledge_level !== null && k.knowledge_level < 80);
    const masteredTopics = knowledgeAll.filter((k) => k.knowledge_level !== null && k.knowledge_level >= 80);

    const reviewRecommendations = weakTopics.map((k, idx) => ({
      priority_rank: idx + 1,
      tag_name: k.tag_name,
      knowledge_level: k.knowledge_level,
      lesson_id: k.lesson_id,
      reason: `คะแนนในหัวข้อ ${k.tag_name} อยู่ที่ ${k.knowledge_level}% (ต่ำกว่าเกณฑ์ 80%) แนะนำให้ทบทวนบทเรียน`,
    }));

    const pretestInfo = userPretestBreakdown.get(userId) || null;
    const hasData = progressList.some((p) => p.attemptCount > 0) || !!pretestInfo;
    const latestProg = progressList.find((p) => p.attemptCount > 0) || null;

    res.json({
      success: true,
      hasData,
      hasPretest: !!pretestInfo,
      summary: {
        totalLessons: items.length,
        completedCount,
        unlockedCount,
        lockedCount,
        overallProgressPercent,
      },
      scores: {
        pretest: pretestInfo
          ? pretestInfo
          : latestProg
          ? {
              score_percentage: Math.round(latestProg.activityAvg || latestProg.postScore || 0),
              correct_answers: Math.round(((latestProg.activityAvg || 0) / 100) * 10),
              total_questions: 10,
            }
          : null,
      },
      knowledge: {
        all: knowledgeAll,
        weakTopics,
        masteredTopics,
      },
      reviewRecommendations,
      learningPath: {
        summary_note: hasData
          ? "เส้นทางการเรียนรู้ถูกปรับตามระดับความก้าวหน้าของคุณแล้ว"
          : "เริ่มต้นเรียนจากบทที่ 1 เพื่อปูพื้นฐาน Object-Oriented Programming",
        recommend_bank: completedCount === items.length && items.length > 0,
        items: items.map((i) => ({
          lesson_id: i.module.id,
          status: i.status === "UNLOCKED" ? "CURRENT_START" : i.status,
          reason: `ระดับ Bloom: ${i.module.bloomLevel}`,
          lesson: { id: i.module.id, title: i.module.title },
        })),
      },
      recentActivities: progressList
        .filter((p) => p.attemptCount > 0)
        .map((p) => ({
          quiz_type: p.isMastered ? "POSTTEST" : "EXERCISE",
          lesson_title: p.module.title,
          tag_name: p.module.bloomLevel,
          is_correct: p.postScore >= 80,
          created_at: p.updatedAt,
        })),
    });
  } catch (err) {
    console.error("Dashboard error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/learner/learning-path", async (req, res) => {
  try {
    const items = await buildModulesAndProgress(req.user.id);
    const completedCount = items.filter((i) => i.status === "COMPLETED").length;
    const overallPct = items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;
    const currentItem = items.find((i) => i.status === "UNLOCKED" || i.status === "IN_PROGRESS") || items[items.length - 1];

    res.json({
      success: true,
      learningPath: {
        overall_percent: overallPct,
        current_chapter_no: currentItem ? currentItem.module.chapterNo : 1,
        total_chapters: items.length,
        summary_note: "ติดตามความก้าวหน้าและเรียนตามลำดับ: อ่านบทเรียน → ทำแบบฝึกหัด → แบบทดสอบท้ายบท",
        recommend_bank: completedCount === items.length && items.length > 0,
        items: items.map((i) => ({
          lesson_id: i.module.id,
          order_index: i.module.chapterNo,
          subtitle: CHAPTER_SUBTITLES[i.module.chapterNo] || i.module.bloomLevel,
          status: i.status === "UNLOCKED" ? "CURRENT_START" : i.status,
          reason: `บทที่ ${i.module.chapterNo} • Bloom Level: ${i.module.bloomLevel}`,
          reading_done: i.readingDone,
          exercise_unlocked: i.status !== "LOCKED" && i.readingDone,
          exercise_done: i.exerciseDone,
          posttest_unlocked: i.status !== "LOCKED" && i.exerciseDone,
          posttest_passed: i.posttestPassed,
          sub_lessons: i.subLessons,
          lesson: { id: i.module.id, title: i.module.title },
        })),
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/learner/lessons", async (req, res) => {
  try {
    const items = await buildModulesAndProgress(req.user.id);
    const lessons = items.map((i) => ({
      id: i.module.id,
      order_index: i.module.chapterNo,
      title: i.module.title,
      subtitle: CHAPTER_SUBTITLES[i.module.chapterNo] || i.module.bloomLevel,
      description: `บทเรียนระดับ ${i.module.bloomLevel} • ครอบคลุม ${i.module.concepts.length} แนวคิดหลัก`,
      status: i.status,
      topics: i.module.concepts.map((c) => ({ id: c.id, tag_name: c.name })),
      sub_lessons: i.subLessons,
    }));
    res.json({ success: true, lessons });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/learner/lessons/:id", async (req, res) => {
  try {
    const moduleId = Number(req.params.id);
    const mod = await prisma.module.findUnique({
      where: { id: moduleId },
      include: {
        concepts: {
          include: { correctiveMaterials: true },
        },
      },
    });

    if (!mod) return res.status(404).json({ success: false, error: "ไม่พบบทเรียน" });

    const prog = await prisma.learningProgress.findUnique({
      where: { userId_moduleId: { userId: req.user.id, moduleId } },
    });

    const subLessons = SUB_LESSONS_BY_CHAPTER[mod.chapterNo] || [];
    const contents =
      subLessons.length > 0
        ? subLessons.map((s) => ({
            id: s.id,
            title: s.title,
            body: s.body,
            code_snippet: s.code_snippet,
            image_url: null,
          }))
        : mod.concepts.flatMap((concept) =>
            concept.correctiveMaterials.map((mat) => ({
              title: `${concept.name} — ${mat.title} (${mat.level})`,
              body: mat.contentBody,
              code_snippet: mat.codeExample,
              image_url: null,
            }))
          );

    res.json({
      success: true,
      lesson: {
        id: mod.id,
        order_index: mod.chapterNo,
        title: mod.title,
        description: `บทเรียนระดับ ${mod.bloomLevel}`,
        topics: mod.concepts.map((c) => ({ knowledge_tag: { tag_name: c.name } })),
        contents,
      },
      progress: {
        reading_percent: prog ? (prog.isMastered ? 100 : 50) : 0,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/learner/lessons/:id/complete-reading", async (req, res) => {
  try {
    const moduleId = Number(req.params.id);
    const userId = req.user.id;
    const mod = await prisma.module.findUnique({ where: { id: moduleId } });
    if (mod) {
      const readSet = userSubRead.get(userId) || new Set();
      (SUB_LESSONS_BY_CHAPTER[mod.chapterNo] || []).forEach((s) => readSet.add(s.id));
      userSubRead.set(userId, readSet);
    }

    await prisma.learningProgress.upsert({
      where: { userId_moduleId: { userId, moduleId } },
      update: {},
      create: { userId, moduleId, activityAvg: 0, postScore: 0, isMastered: false, attemptCount: 0 },
    });
    res.json({ success: true, reading_percent: 100 });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/learner/knowledge", async (req, res) => {
  try {
    const userId = req.user.id;
    const [concepts, progressList] = await Promise.all([
      prisma.concept.findMany({ include: { module: true } }),
      prisma.learningProgress.findMany({ where: { userId } }),
    ]);

    const knowledge = concepts.map((c) => {
      const prog = progressList.find((p) => p.moduleId === c.moduleId);
      const level = prog && prog.attemptCount > 0 ? Math.round(prog.postScore || prog.activityAvg) : null;
      return {
        knowledge_tag_id: c.id,
        tag_name: c.name,
        description: `บทที่ ${c.module.chapterNo}: ${c.module.title}`,
        lesson_id: c.moduleId,
        knowledge_level: level,
        correct_attempts: prog ? Math.round(((level || 0) / 100) * prog.attemptCount) : 0,
        total_attempts: prog ? prog.attemptCount : 0,
        status: level === null ? "ยังไม่มีข้อมูล" : level >= 80 ? "ผ่านเกณฑ์" : level >= 50 ? "ปานกลาง" : "ควรทบทวน",
      };
    });

    const recommendations = knowledge
      .filter((k) => k.knowledge_level !== null && k.knowledge_level < 80)
      .map((k, idx) => ({
        priority_rank: idx + 1,
        tag_name: k.tag_name,
        knowledge_level: k.knowledge_level,
        lesson_id: k.lesson_id,
        reason: `ควรทบทวน ${k.tag_name} เพื่อยกระดับความรู้ให้ถึงเกณฑ์ 80%`,
      }));

    res.json({ success: true, knowledge, recommendations });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ── QUIZ & QUESTION BANK ENDPOINTS (/api/quiz/...) ──
router.use("/quiz", verifyToken);

async function createQuizSession(userId, mode, moduleId = null) {
  const where = moduleId ? { concept: { moduleId } } : {};
  const rawQuestions = await prisma.question.findMany({
    where,
    include: { concept: { include: { module: true } } },
    orderBy: { id: "asc" },
  });

  const formatted = rawQuestions.map((q) => ({
    id: q.id,
    question_id: q.id,
    question_text: q.questionText,
    difficulty: difficultyLabel(q.difficulty),
    code_snippet: null,
    tags: [{ knowledge_tag_id: q.conceptId, name: q.concept.name }],
    options: formatChoicesToOptions(q.choices),
    correct_key: resolveCorrectKey(q),
    explanation: q.explanation,
    moduleId: q.concept.moduleId,
    chapterNo: q.concept.module.chapterNo,
    moduleTitle: q.concept.module.title,
    selected_option: null,
  }));

  const sessionId = nextSessionId++;
  quizSessions.set(sessionId, {
    id: sessionId,
    userId,
    mode,
    moduleId,
    startedAt: Date.now(),
    questions: formatted,
    answers: {},
  });

  return {
    sessionId,
    session_id: sessionId,
    questions: formatted.map(({ correct_key, explanation, ...pub }) => pub),
  };
}

router.post("/quiz/pretest/start", async (req, res) => {
  try {
    const data = await createQuizSession(req.user.id, "PRETEST", null);
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/quiz/exercise/start", async (req, res) => {
  try {
    const lessonId = req.body.lessonId ? Number(req.body.lessonId) : null;
    const data = await createQuizSession(req.user.id, "EXERCISE", lessonId);
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/quiz/posttest/start", async (req, res) => {
  try {
    const lessonId = req.body.lessonId ? Number(req.body.lessonId) : null;
    const data = await createQuizSession(req.user.id, "POSTTEST", lessonId);
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/quiz/sessions/:sessionId/answer", (req, res) => {
  const session = quizSessions.get(Number(req.params.sessionId));
  if (!session) return res.status(404).json({ success: false, error: "ไม่พบเซสชันแบบทดสอบ" });

  const { questionId, selectedOption } = req.body;
  session.answers[Number(questionId)] = selectedOption;
  const q = session.questions.find((item) => item.id === Number(questionId));
  const is_correct = q ? q.correct_key === selectedOption : false;

  if (is_correct && q) {
    const solved = userSolvedQuestions.get(session.userId) || new Set();
    solved.add(q.id);
    userSolvedQuestions.set(session.userId, solved);
  }

  res.json({
    success: true,
    is_correct,
    correct_option: q ? q.correct_key : "A",
    explanation: q ? q.explanation : "",
  });
});

router.post("/quiz/sessions/:sessionId/complete", async (req, res) => {
  try {
    const session = quizSessions.get(Number(req.params.sessionId));
    if (!session) return res.status(404).json({ success: false, error: "ไม่พบเซสชันแบบทดสอบ" });

    const total = session.questions.length;
    let correct = 0;
    const touchedModules = new Set();
    const byLesson = {};

    for (const q of session.questions) {
      touchedModules.add(q.moduleId);
      if (!byLesson[q.moduleId]) {
        byLesson[q.moduleId] = {
          lesson_id: q.moduleId,
          order_index: q.chapterNo,
          lesson_title: q.moduleTitle,
          total: 0,
          correct: 0,
        };
      }
      byLesson[q.moduleId].total++;
      if (session.answers[q.id] === q.correct_key) {
        correct++;
        byLesson[q.moduleId].correct++;
      }
    }

    const scorePercentage = total > 0 ? Math.round((correct / total) * 100) : 0;
    const timeSpentSeconds = Math.max(1, Math.floor((Date.now() - session.startedAt) / 1000));

    if (session.mode === "EXERCISE" && session.moduleId) {
      const exSet = userExerciseDone.get(session.userId) || new Set();
      exSet.add(session.moduleId);
      userExerciseDone.set(session.userId, exSet);
    }

    for (const moduleId of touchedModules) {
      const modStats = byLesson[moduleId];
      const modPct = modStats && modStats.total > 0 ? Math.round((modStats.correct / modStats.total) * 100) : scorePercentage;

      await prisma.learningProgress.upsert({
        where: { userId_moduleId: { userId: session.userId, moduleId } },
        update: {
          activityAvg: session.mode !== "POSTTEST" ? modPct : undefined,
          postScore: session.mode === "POSTTEST" ? modPct : undefined,
          isMastered: session.mode === "POSTTEST" ? modPct >= 80 : undefined,
          attemptCount: { increment: 1 },
        },
        create: {
          userId: session.userId,
          moduleId,
          activityAvg: session.mode !== "POSTTEST" ? modPct : 0,
          postScore: session.mode === "POSTTEST" ? modPct : 0,
          isMastered: session.mode === "POSTTEST" && modPct >= 80,
          attemptCount: 1,
        },
      });
    }

    const chapterBreakdown = Object.values(byLesson)
      .sort((a, b) => a.order_index - b.order_index)
      .map((c) => ({
        ...c,
        percentage: c.total > 0 ? Math.round((c.correct / c.total) * 100) : 0,
      }));

    if (session.mode === "PRETEST") {
      userPretestBreakdown.set(session.userId, {
        score_percentage: scorePercentage,
        correct_answers: correct,
        total_questions: total,
        time_spent_seconds: timeSpentSeconds,
        chapter_breakdown: chapterBreakdown,
      });
    }

    res.json({
      success: true,
      result: {
        total_questions: total,
        correct_answers: correct,
        score_percentage: scorePercentage,
        time_spent_seconds: timeSpentSeconds,
        passed: scorePercentage >= 80,
        chapter_breakdown: chapterBreakdown,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.get("/quiz/question-bank", async (req, res) => {
  try {
    const { search, tagId, difficulty, lessonId } = req.query;
    const rawQuestions = await prisma.question.findMany({
      include: { concept: { include: { module: true } } },
      orderBy: { id: "asc" },
    });

    const solved = userSolvedQuestions.get(req.user.id) || new Set();

    let questions = rawQuestions.map((q) => ({
      id: q.id,
      lesson_id: q.concept.moduleId,
      order_index: q.concept.module.chapterNo,
      lesson_title: q.concept.module.title,
      question_text: q.questionText,
      difficulty: difficultyLabel(q.difficulty),
      code_snippet: null,
      solved: solved.has(q.id),
      options: formatChoicesToOptions(q.choices),
      tags: [{ knowledge_tag_id: q.conceptId, name: q.concept.name }],
    }));

    if (search) {
      const s = String(search).toLowerCase();
      questions = questions.filter((q) => q.question_text.toLowerCase().includes(s));
    }
    if (tagId) {
      questions = questions.filter((q) => q.tags.some((t) => t.knowledge_tag_id === Number(tagId)));
    }
    if (lessonId) {
      questions = questions.filter((q) => q.lesson_id === Number(lessonId));
    }
    if (difficulty) {
      questions = questions.filter((q) => q.difficulty === String(difficulty).toUpperCase());
    }

    res.json({ success: true, questions, total_all: rawQuestions.length, solved_count: solved.size });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/quiz/question-bank/:id/submit", async (req, res) => {
  try {
    const q = await prisma.question.findUnique({ where: { id: Number(req.params.id) } });
    if (!q) return res.status(404).json({ success: false, error: "ไม่พบคำถาม" });

    const correctKey = resolveCorrectKey(q);
    const is_correct = req.body.selectedOption === correctKey;

    if (is_correct) {
      const solved = userSolvedQuestions.get(req.user.id) || new Set();
      solved.add(q.id);
      userSolvedQuestions.set(req.user.id, solved);
    }

    res.json({
      success: true,
      is_correct,
      correct_option: correctKey,
      explanation: q.explanation,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

router.post("/quiz/ai-hint", async (req, res) => {
  try {
    const q = await prisma.question.findUnique({
      where: { id: Number(req.body.questionId) },
      include: { concept: true },
    });
    const hintText = q
      ? `คำใบ้สำหรับหัวข้อ "${q.concept.name}": ${q.explanation}`
      : "ลองทบทวนหลักการ Encapsulation, Inheritance และ Polymorphism ในโจทย์ข้อนี้ดูอีกครั้ง";
    res.json({
      success: true,
      hint: hintText,
      recommendation: hintText,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
