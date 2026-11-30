const prisma = require("../config/prisma");
const adaptiveEngine = require("../services/AdaptiveEngine");
const contentService = require("../services/ContentService");
const evaluationService = require("../services/EvaluationService");

exports.getAdaptiveQuestions = async (req, res) => {
  try {
    const difficulty = req.query.difficulty || 2;
    const questions = await contentService.getQuestionsByDifficulty(req.params.id, difficulty);
    res.json({ success: true, questions });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.submitQuiz = async (req, res) => {
  try {
    const userId = req.user.id;
    const { moduleId, answers, activityScore } = req.body;

    const existingProgress = await prisma.learningProgress.findUnique({
      where: { userId_moduleId: { userId, moduleId: Number(moduleId) } }
    });
    const attemptCount = (existingProgress ? existingProgress.attemptCount : 0) + 1;

    const { result, details } = await evaluationService.gradeSubmission(answers);
    const decision = adaptiveEngine.decideNextPath(result, attemptCount);
    const correctiveMaterials = !decision.isUnlockedNext
      ? await contentService.getCorrectiveMaterials(result.wrongConceptCodes, decision.remedialLevel)
      : [];

    await prisma.learningProgress.upsert({
      where: { userId_moduleId: { userId, moduleId: Number(moduleId) } },
      update: {
        postScore: result.scorePercent,
        activityAvg: activityScore ?? existingProgress?.activityAvg ?? result.scorePercent,
        isMastered: decision.isUnlockedNext || (existingProgress?.isMastered ?? false),
        attemptCount
      },
      create: {
        userId,
        moduleId: Number(moduleId),
        postScore: result.scorePercent,
        activityAvg: activityScore ?? result.scorePercent,
        isMastered: decision.isUnlockedNext,
        attemptCount
      }
    });

    res.json({ success: true, evaluation: result, details, decision, correctiveMaterials });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.createQuestion = async (req, res) => {
  try {
    const { conceptId, difficulty, questionText, choices, correctAnswer, explanation } = req.body;
    const created = await prisma.question.create({
      data: {
        conceptId: Number(conceptId),
        difficulty: Number(difficulty),
        questionText,
        choices,
        correctAnswer,
        explanation
      }
    });
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};

exports.getE1E2Report = async (req, res) => {
  try {
    const report = await evaluationService.calculateE1E2(req.params.moduleId);
    res.json({ success: true, report });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};