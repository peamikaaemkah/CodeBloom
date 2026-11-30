const prisma = require("../config/prisma");
const Question = require("../models/Question");
const AssessmentResult = require("../models/AssessmentResult");

class EvaluationService {
  async gradeSubmission(submittedAnswers) {
    const questionIds = submittedAnswers.map((a) => Number(a.questionId));
    const dbQuestions = await prisma.question.findMany({
      where: { id: { in: questionIds } },
      include: { concept: true }
    });

    let correctCount = 0;
    const wrongConceptCodes = [];
    const details = [];

    for (const sub of submittedAnswers) {
      const record = dbQuestions.find((q) => q.id === Number(sub.questionId));
      if (!record) continue;

      const qObj = new Question(record);
      const isCorrect = qObj.checkAnswer(sub.selectedAnswer);
      if (isCorrect) correctCount++;
      else wrongConceptCodes.push(record.concept.code);

      details.push({
        questionId: qObj.id,
        isCorrect,
        explanation: qObj.explanation
      });
    }

    const result = new AssessmentResult(submittedAnswers.length, correctCount, wrongConceptCodes);
    return { result, details };
  }

  async calculateE1E2(moduleId) {
    const records = await prisma.learningProgress.findMany({ where: { moduleId: Number(moduleId) } });
    if (!records.length) return { E1: 0, E2: 0, studentCount: 0, status: "ยังไม่มีข้อมูลผู้เรียน" };

    const avgE1 = records.reduce((sum, r) => sum + r.activityAvg, 0) / records.length;
    const avgE2 = records.reduce((sum, r) => sum + r.postScore, 0) / records.length;
    return {
      studentCount: records.length,
      E1: Number(avgE1.toFixed(2)),
      E2: Number(avgE2.toFixed(2)),
      isEffective: avgE1 >= 80 && avgE2 >= 80
    };
  }
}
module.exports = new EvaluationService();