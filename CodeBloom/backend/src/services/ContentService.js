const prisma = require("../config/prisma");
const Question = require("../models/Question");

class ContentService {
  async getModulesForUser(userId, role) {
    const modules = await prisma.module.findMany({ orderBy: { chapterNo: "asc" }, include: { concepts: true } });
    if (role === "ADMIN") return modules.map((m) => ({ ...m, isUnlocked: true }));

    const progress = await prisma.learningProgress.findMany({ where: { userId }, include: { module: true } });
    return modules.map((m) => {
      const prev = progress.find((p) => p.module.chapterNo === m.chapterNo - 1);
      const current = progress.find((p) => p.moduleId === m.id);
      return {
        ...m,
        isUnlocked: m.chapterNo === 1 || (prev ? prev.isMastered : false),
        progress: current || null
      };
    });
  }

  async getQuestionsByDifficulty(moduleId, difficulty = 2) {
    const rows = await prisma.question.findMany({
      where: { concept: { moduleId: Number(moduleId) }, difficulty: Number(difficulty) },
      include: { concept: true }
    });
    return rows.map((r) => {
      const q = new Question(r);
      return { id: q.id, conceptCode: r.concept.code, difficulty: q.difficulty, questionText: q.questionText, choices: q.choices };
    });
  }

  async getCorrectiveMaterials(wrongConceptCodes, remedialLevel) {
    if (!wrongConceptCodes.length) return [];
    return await prisma.correctiveMaterial.findMany({
      where: {
        concept: { code: { in: wrongConceptCodes } },
        level: remedialLevel === "INTENSIVE" ? { in: ["BASIC", "INTENSIVE"] } : "BASIC"
      },
      include: { concept: { select: { code: true, name: true } } }
    });
  }
}
module.exports = new ContentService();