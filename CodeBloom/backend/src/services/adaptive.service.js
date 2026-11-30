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

  for (const lesson of sortedLessons) {
    const scoreObj = chapterScores.find((c) => c.lesson_id === lesson.id);
    const pct = scoreObj ? scoreObj.percentage : 0;

    if (allPassed) {
      pathItems.push({
        lesson_id: lesson.id,
        sequence_order: lesson.order_index,
        status: "UNLOCKED",
        progress_status: "UNLOCKED",
        reason: `ผ่านเกณฑ์ Pre-test (${pct}%) ปลดล็อกทุกบทเรียนและแนะนำเข้าทำคลังโจทย์`,
        unlocked: true,
      });
    } else if (lesson.order_index < firstWeakLesson.order_index) {
      // Chapters before the first weak chapter passed >= 80%
      pathItems.push({
        lesson_id: lesson.id,
        sequence_order: lesson.order_index,
        status: "PASSED_PRETEST",
        progress_status: "COMPLETED",
        reason: `คะแนน Pre-test ${pct}% (≥ 80%) ผ่านเกณฑ์พื้นฐานแล้ว`,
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
        reason: `รอดำเนินการเรียนบทที่ ${firstWeakLesson.order_index} ให้ผ่านเกณฑ์ก่อน`,
        unlocked: false,
      });
    }
  }

  return {
    starting_lesson_id: allPassed ? (sortedLessons[0]?.id || null) : firstWeakLesson.id,
    recommend_bank: allPassed,
    summary_note: allPassed
      ? "ผู้เรียนผ่านเกณฑ์ Pre-test ตั้งแต่ 80% ขึ้นไปทุกบทเรียน ระบบปลดล็อกทุกบทเรียนและแนะนำให้ฝึกฝนเพิ่มเติมในคลังโจทย์"
      : `ระบบวิเคราะห์ผล Pre-test แล้ว แนะนำให้เริ่มต้นเรียนที่ "${firstWeakLesson.title}" เป็นลำดับแรก`,
    items: pathItems,
  };
}

function evaluatePosttestPassRules(posttestPercentage, topicKnowledgeList) {
  const scorePassed = posttestPercentage >= 80;
  const weakTopics = topicKnowledgeList.filter(
    (t) => t.knowledge_level === null || t.knowledge_level < 50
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
  // Filter topics where real attempts exist and knowledge_level < 80%
  const weak = knowledgeRecords
    .filter((k) => k.total_attempts > 0 && k.knowledge_level < 80)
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
      reason: `ระดับความรู้หัวข้อ ${item.knowledge_tag?.tag_name || item.tag_name} อยู่ที่ ${item.knowledge_level}% (ตอบถูก ${item.correct_attempts}/${item.total_attempts} ครั้ง) ซึ่งต่ำกว่าเกณฑ์ 80%`,
    };
  });
}

/**
 * Database-integrated Adaptive Operations
 */
async function updateLearnerKnowledgeFromAttempt(tx, userId, knowledgeTagId, isCorrect) {
  if (!knowledgeTagId) return null;

  const existing = await tx.learnerKnowledge.findUnique({
    where: {
      user_id_knowledge_tag_id: {
        user_id: userId,
        knowledge_tag_id: knowledgeTagId,
      },
    },
  });

  const newTotal = (existing?.total_attempts || 0) + 1;
  const newCorrect = (existing?.correct_attempts || 0) + (isCorrect ? 1 : 0);
  const newLevel = calculateKnowledgePercentage(newCorrect, newTotal) || 0;

  return tx.learnerKnowledge.upsert({
    where: {
      user_id_knowledge_tag_id: {
        user_id: userId,
        knowledge_tag_id: knowledgeTagId,
      },
    },
    update: {
      total_attempts: newTotal,
      correct_attempts: newCorrect,
      knowledge_level: newLevel,
    },
    create: {
      user_id: userId,
      knowledge_tag_id: knowledgeTagId,
      total_attempts: newTotal,
      correct_attempts: newCorrect,
      knowledge_level: newLevel,
    },
  });
}

async function ensureInitialLearnerState(userId) {
  const lessons = await prisma.lesson.findMany({
    where: { deleted_at: null, is_published: true },
    orderBy: { order_index: "asc" },
  });

  for (const lesson of lessons) {
    const existingProg = await prisma.learnerProgress.findUnique({
      where: { user_id_lesson_id: { user_id: userId, lesson_id: lesson.id } },
    });
    if (!existingProg) {
      // Initially unlock Lesson 1 by default until Pre-test updates the path
      const isFirst = lesson.order_index === 1;
      await prisma.learnerProgress.create({
        data: {
          user_id: userId,
          lesson_id: lesson.id,
          status: isFirst ? "UNLOCKED" : "LOCKED",
          reading_percent: 0,
        },
      });
      if (isFirst) {
        await prisma.lessonUnlock.upsert({
          where: { user_id_lesson_id: { user_id: userId, lesson_id: lesson.id } },
          update: {},
          create: {
            user_id: userId,
            lesson_id: lesson.id,
            unlock_type: "INITIAL",
          },
        });
      }
    }
  }
}

async function applyPretestLearningPath(userId, chapterScores) {
  const lessons = await prisma.lesson.findMany({
    where: { deleted_at: null, is_published: true },
    orderBy: { order_index: "asc" },
  });

  const evaluation = evaluatePretestRules(lessons, chapterScores);

  const learningPath = await prisma.learningPath.upsert({
    where: { user_id: userId },
    update: {
      starting_lesson: evaluation.starting_lesson_id,
      summary_note: evaluation.summary_note,
      recommend_bank: evaluation.recommend_bank,
    },
    create: {
      user_id: userId,
      starting_lesson: evaluation.starting_lesson_id,
      summary_note: evaluation.summary_note,
      recommend_bank: evaluation.recommend_bank,
    },
  });

  for (const item of evaluation.items) {
    await prisma.learningPathItem.upsert({
      where: {
        learning_path_id_lesson_id: {
          learning_path_id: learningPath.id,
          lesson_id: item.lesson_id,
        },
      },
      update: {
        sequence_order: item.sequence_order,
        status: item.status,
        reason: item.reason,
      },
      create: {
        learning_path_id: learningPath.id,
        lesson_id: item.lesson_id,
        sequence_order: item.sequence_order,
        status: item.status,
        reason: item.reason,
      },
    });

    // Update LearnerProgress & LessonUnlock
    const currentProg = await prisma.learnerProgress.findUnique({
      where: { user_id_lesson_id: { user_id: userId, lesson_id: item.lesson_id } },
    });

    const finalStatus =
      currentProg?.status === "COMPLETED" ? "COMPLETED" : item.progress_status;

    await prisma.learnerProgress.upsert({
      where: { user_id_lesson_id: { user_id: userId, lesson_id: item.lesson_id } },
      update: {
        status: finalStatus,
        completed_at: finalStatus === "COMPLETED" ? (currentProg?.completed_at || new Date()) : null,
      },
      create: {
        user_id: userId,
        lesson_id: item.lesson_id,
        status: finalStatus,
        reading_percent: finalStatus === "COMPLETED" ? 100 : 0,
        completed_at: finalStatus === "COMPLETED" ? new Date() : null,
      },
    });

    if (item.unlocked) {
      await prisma.lessonUnlock.upsert({
        where: { user_id_lesson_id: { user_id: userId, lesson_id: item.lesson_id } },
        update: { unlock_type: "PRETEST_RULE" },
        create: {
          user_id: userId,
          lesson_id: item.lesson_id,
          unlock_type: "PRETEST_RULE",
        },
      });
    }
  }

  return evaluation;
}

module.exports = {
  calculateKnowledgePercentage,
  evaluatePretestRules,
  evaluatePosttestPassRules,
  buildReviewRecommendations,
  updateLearnerKnowledgeFromAttempt,
  ensureInitialLearnerState,
  applyPretestLearningPath,
};
