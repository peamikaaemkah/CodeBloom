const { prisma } = require("../db");

/**
 * Pure Rule-Based Calculation Functions (Exported for Unit Testing)
 */
function calculateKnowledgePercentage(correctAttempts, totalAttempts) {
  if (!totalAttempts || totalAttempts <= 0) {
    return null; // Explicitly null when no real attempts exist (prevent division by zero)
  }
  return Math.round((correctAttempts / totalAttempts) * 10000) / 100;
}

function evaluatePretestRules(lessons, chapterScores) {
  // Sort lessons by order_index ascending
  const sortedLessons = [...lessons].sort((a, b) => a.order_index - b.order_index);
  let firstWeakLesson = null;

  for (const lesson of sortedLessons) {
    const scoreObj = chapterScores.find((c) => c.lesson_id === lesson.id);
    const pct = scoreObj ? scoreObj.percentage : 0;
    if (pct < 80 && !firstWeakLesson) {
      firstWeakLesson = lesson;
    }
  }

  const allPassed = firstWeakLesson === null && sortedLessons.length > 0;
  const pathItems = [];

  // Every chapter scored >= 80% counts as passed (skipped), wherever it sits.
  // Only chapters below 80% must be studied: the first one opens now, later ones open in order.
  for (const lesson of sortedLessons) {
    const scoreObj = chapterScores.find((c) => c.lesson_id === lesson.id);
    const pct = scoreObj ? scoreObj.percentage : 0;

    if (pct >= 80) {
      pathItems.push({
        lesson_id: lesson.id,
        sequence_order: lesson.order_index,
        status: "PASSED_PRETEST",
        progress_status: "COMPLETED",
        reason: allPassed
          ? `ผ่านเกณฑ์ Pre-test (${pct}%) ทำคลังโจทย์เพิ่มเติมได้`
          : `คะแนน Pre-test ${pct}% (≥ 80%) ผ่านเกณฑ์แล้ว ไม่ต้องเรียนบทนี้`,
        unlocked: true,
      });
    } else if (lesson.id === firstWeakLesson.id) {
      pathItems.push({
        lesson_id: lesson.id,
        sequence_order: lesson.order_index,
        status: "CURRENT_START",
        progress_status: "UNLOCKED",
        reason: `บทแรกที่คะแนน Pre-test ต่ำกว่า 80% (${pct}%) กำหนดเป็นบทเริ่มต้น`,
        unlocked: true,
      });
    } else {
      pathItems.push({
        lesson_id: lesson.id,
        sequence_order: lesson.order_index,
        status: "LOCKED",
        progress_status: "LOCKED",
        reason: `คะแนน Pre-test ${pct}% (ต่ำกว่า 80%) ต้องเรียนบทนี้ หลังผ่านบทก่อนหน้าที่ยังไม่ผ่าน`,
        unlocked: false,
      });
    }
  }

  return {
    starting_lesson_id: allPassed ? (sortedLessons[0]?.id || null) : firstWeakLesson.id,
    recommend_bank: allPassed,
    summary_note: allPassed
      ? "ผู้เรียนผ่านเกณฑ์ Pre-test ตั้งแต่ 80% ขึ้นไปทุกบทเรียน สามารถทำคลังโจทย์เพิ่มเติมได้"
      : `ระบบวิเคราะห์ผล Pre-test แล้ว แนะนำให้เริ่มต้นเรียนที่ "${firstWeakLesson.title}" เป็นลำดับแรก`,
    items: pathItems,
  };
}

function evaluatePosttestPassRules(posttestPercentage, topicKnowledgeList) {
  const scorePassed = posttestPercentage >= 80;
  // A tag with no questions yet cannot be measured, so it does not block the lesson
  const weakTopics = topicKnowledgeList.filter(
    (t) => t.has_questions !== false && (t.knowledge_level === null || t.knowledge_level < 50)
  );
  const topicsPassed = weakTopics.length === 0;
  const passed = scorePassed && topicsPassed;

  const reasons = [];
  if (!scorePassed) {
    reasons.push(`คะแนน Post-test รวมได้ ${posttestPercentage}% (เกณฑ์ผ่านต้องไม่น้อยกว่า 80%)`);
  }
  if (!topicsPassed) {
    const names = weakTopics.map((t) => `${t.tag_name} (${t.knowledge_level ?? 0}%)`).join(", ");
    reasons.push(`ระดับความรู้รายหัวข้อในบทนี้ยังไม่ถึง 50%: ${names}`);
  }

  return {
    passed,
    scorePassed,
    topicsPassed,
    weakTopics,
    reasons,
  };
}

function buildReviewRecommendations(knowledgeRecords, lessonTopics) {
  // Filter topics where real attempts exist and knowledge_level < 50% (topic pass threshold)
  const weak = knowledgeRecords
    .filter((k) => k.total_attempts > 0 && k.knowledge_level < 50)
    .sort((a, b) => a.knowledge_level - b.knowledge_level);

  return weak.map((item, idx) => {
    const relatedTopic = lessonTopics.find((lt) => lt.knowledge_tag_id === item.knowledge_tag_id);
    return {
      priority_rank: idx + 1,
      knowledge_tag_id: item.knowledge_tag_id,
      tag_name: item.knowledge_tag?.tag_name || item.tag_name,
      knowledge_level: item.knowledge_level,
      correct_attempts: item.correct_attempts,
      total_attempts: item.total_attempts,
      lesson_id: relatedTopic?.lesson_id || null,
      lesson_title: relatedTopic?.lesson?.title || null,
      reason: `ระดับความรู้หัวข้อ ${item.knowledge_tag?.tag_name || item.tag_name} อยู่ที่ ${item.knowledge_level}% (ตอบถูก ${item.correct_attempts}/${item.total_attempts} ครั้ง) ซึ่งต่ำกว่าเกณฑ์ 50%`,
    };
  });
}

/**
 * Database-integrated Adaptive Operations (new 18-table schema)
 * Functions taking `tx` run inside the caller's prisma.$transaction.
 */

// Adds answers to UserMastery: answers = [{ tagId, isCorrect }]. Aggregated per tag.
async function applyMasteryAttempts(tx, userId, answers) {
  const byTag = new Map();
  for (const a of answers) {
    if (!a.tagId) continue;
    const agg = byTag.get(a.tagId) || { correct: 0, wrong: 0 };
    if (a.isCorrect) agg.correct++;
    else agg.wrong++;
    byTag.set(a.tagId, agg);
  }
  if (byTag.size === 0) return [];

  const existing = await tx.userMastery.findMany({
    where: { userId, tagId: { in: [...byTag.keys()] } },
  });
  const existingByTag = new Map(existing.map((m) => [m.tagId, m]));

  const updated = [];
  for (const [tagId, agg] of byTag) {
    const prev = existingByTag.get(tagId);
    const correctCount = (prev?.correctCount || 0) + agg.correct;
    const wrongCount = (prev?.wrongCount || 0) + agg.wrong;
    const masteryScore = calculateKnowledgePercentage(correctCount, correctCount + wrongCount) || 0;
    updated.push(
      await tx.userMastery.upsert({
        where: { userId_tagId: { userId, tagId } },
        update: { correctCount, wrongCount, masteryScore },
        create: { userId, tagId, correctCount, wrongCount, masteryScore },
      })
    );
  }
  return updated;
}

async function ensureInitialLearnerState(userId) {
  const lessons = await prisma.lesson.findMany({
    select: { lessonId: true, orderIndex: true },
    orderBy: { orderIndex: "asc" },
  });
  if (lessons.length === 0) return;

  const firstOrder = lessons[0].orderIndex;

  // Creates only the missing rows; existing progress is never overwritten
  await prisma.learningProgress.createMany({
    data: lessons.map((lesson) => {
      const isFirst = lesson.orderIndex === firstOrder;
      return {
        userId,
        lessonId: lesson.lessonId,
        isUnlocked: isFirst,
        reason: isFirst ? "บทแรกเปิดให้เรียนโดยอัตโนมัติ (รอผล Pre-test)" : "รอผ่านบทก่อนหน้า",
      };
    }),
    skipDuplicates: true,
  });
}

// UC-18: apply the Pre-test outcome. chapterScores = [{ lesson_id, percentage }]
// A lesson already passed stays passed; every other lesson is opened or locked by this result.
async function applyPretestLearningPath(tx, userId, chapterScores) {
  const lessons = await tx.lesson.findMany({ orderBy: { orderIndex: "asc" } });
  if (lessons.length === 0) return null;

  const evaluation = evaluatePretestRules(
    lessons.map((l) => ({ id: l.lessonId, order_index: l.orderIndex, title: l.lessonName })),
    chapterScores
  );

  await tx.learningPath.upsert({
    where: { userId },
    update: {
      startingLessonId: evaluation.starting_lesson_id,
      recommendBank: evaluation.recommend_bank,
      summaryNote: evaluation.summary_note,
    },
    create: {
      userId,
      startingLessonId: evaluation.starting_lesson_id,
      recommendBank: evaluation.recommend_bank,
      summaryNote: evaluation.summary_note,
    },
  });

  const progressList = await tx.learningProgress.findMany({ where: { userId } });
  const progressByLesson = new Map(progressList.map((p) => [p.lessonId, p]));

  for (const item of evaluation.items) {
    const prev = progressByLesson.get(item.lesson_id);
    const isPassed = (prev?.isPassed ?? false) || item.status === "PASSED_PRETEST";
    // The Pre-test sets the path: a lesson not yet passed opens only when the path says so
    const isUnlocked = isPassed || item.unlocked;
    // Keep the old reason when an earlier achievement outranks this pre-test's verdict
    const reason = prev?.isPassed && item.status !== "PASSED_PRETEST" ? prev.reason : item.reason;
    await tx.learningProgress.upsert({
      where: { userId_lessonId: { userId, lessonId: item.lesson_id } },
      update: { isPassed, isUnlocked, reason },
      create: { userId, lessonId: item.lesson_id, isPassed, isUnlocked, reason },
    });
  }

  return evaluation;
}

// Topic knowledge for a lesson, in the snake_case shape the rule functions expect
async function getLessonTopicKnowledge(tx, userId, lessonId) {
  const lessonTags = await tx.lessonTag.findMany({
    where: { lessonId },
    include: { knowledgeTag: true, lesson: true },
  });
  const masteries = await tx.userMastery.findMany({
    where: { userId, tagId: { in: lessonTags.map((lt) => lt.tagId) } },
  });
  const masteryByTag = new Map(masteries.map((m) => [m.tagId, m]));
  const withQuestions = await tx.question.groupBy({
    by: ["tagId"],
    where: { tagId: { in: lessonTags.map((lt) => lt.tagId) } },
    _count: { _all: true },
  });
  const tagsWithQuestions = new Set(withQuestions.map((g) => g.tagId));

  const records = lessonTags.map((lt) => {
    const m = masteryByTag.get(lt.tagId);
    const total = m ? m.correctCount + m.wrongCount : 0;
    return {
      knowledge_tag_id: lt.tagId,
      tag_name: lt.knowledgeTag.tagName,
      knowledge_level: m && total > 0 ? m.masteryScore : null,
      correct_attempts: m ? m.correctCount : 0,
      total_attempts: total,
      has_questions: tagsWithQuestions.has(lt.tagId),
    };
  });
  const lessonTopics = lessonTags.map((lt) => ({
    knowledge_tag_id: lt.tagId,
    lesson_id: lt.lessonId,
    lesson: { title: lt.lesson.lessonName },
  }));
  return { records, lessonTopics };
}

// UC-17: apply a Post-test outcome. Passing marks the lesson passed and unlocks the next one.
async function applyPosttestOutcome(tx, userId, lessonId, scorePercentage) {
  const { records, lessonTopics } = await getLessonTopicKnowledge(tx, userId, lessonId);
  const evaluation = evaluatePosttestPassRules(scorePercentage, records);
  const recommendations = buildReviewRecommendations(
    records.filter((r) => r.knowledge_level !== null),
    lessonTopics
  );

  const lesson = await tx.lesson.findUnique({ where: { lessonId } });
  let unlockedNextLesson = null;

  if (evaluation.passed) {
    await tx.learningProgress.upsert({
      where: { userId_lessonId: { userId, lessonId } },
      update: { isPassed: true, isUnlocked: true, reason: `ผ่านแบบทดสอบท้ายบท (Quiz) (${scorePercentage}%)` },
      create: { userId, lessonId, isPassed: true, isUnlocked: true, reason: `ผ่านแบบทดสอบท้ายบท (Quiz) (${scorePercentage}%)` },
    });

    // Next lesson still to study: chapters passed in the Pre-test are skipped
    const later = await tx.lesson.findMany({
      where: { orderIndex: { gt: lesson.orderIndex } },
      orderBy: { orderIndex: "asc" },
    });
    const laterProgress = await tx.learningProgress.findMany({
      where: { userId, lessonId: { in: later.map((l) => l.lessonId) } },
    });
    const passedIds = new Set(laterProgress.filter((p) => p.isPassed).map((p) => p.lessonId));
    const next = later.find((l) => !passedIds.has(l.lessonId)) || null;
    if (next) {
      const reason = `ปลดล็อกจากการผ่านแบบทดสอบท้ายบท (Quiz) บทที่ ${lesson.orderIndex}`;
      const prevNext = await tx.learningProgress.findUnique({
        where: { userId_lessonId: { userId, lessonId: next.lessonId } },
      });
      if (!prevNext?.isUnlocked) {
        await tx.learningProgress.upsert({
          where: { userId_lessonId: { userId, lessonId: next.lessonId } },
          update: { isUnlocked: true, reason },
          create: { userId, lessonId: next.lessonId, isUnlocked: true, reason },
        });
      }
      unlockedNextLesson = { id: next.lessonId, order_index: next.orderIndex, title: next.lessonName };
    }
  } else {
    const prev = await tx.learningProgress.findUnique({ where: { userId_lessonId: { userId, lessonId } } });
    // A failed retake never takes away a lesson that was already passed
    if (!prev?.isPassed) {
      await tx.learningProgress.update({
        where: { userId_lessonId: { userId, lessonId } },
        data: { reason: evaluation.reasons.join(" / ") },
      });
    }
  }

  return { evaluation, recommendations, unlockedNextLesson };
}

module.exports = {
  calculateKnowledgePercentage,
  evaluatePretestRules,
  evaluatePosttestPassRules,
  buildReviewRecommendations,
  applyMasteryAttempts,
  ensureInitialLearnerState,
  applyPretestLearningPath,
  getLessonTopicKnowledge,
  applyPosttestOutcome,
};
