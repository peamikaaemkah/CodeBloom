class AdaptiveEngine {
  constructor(masteryThreshold = 80) {
    this.masteryThreshold = masteryThreshold;
  }

  decideNextPath(assessmentResult, attemptCount) {
    const { scorePercent, wrongConceptCodes } = assessmentResult;

    if (scorePercent >= this.masteryThreshold) {
      const isExcellent = scorePercent >= 95 && attemptCount === 1;
      return {
        status: isExcellent ? "MASTERED_EXCELLENT" : "MASTERED",
        isUnlockedNext: true,
        nextDifficulty: isExcellent ? 3 : 2,
        remedialLevel: null,
        message: isExcellent
          ? "ยอดเยี่ยม! ผ่านเกณฑ์ระดับสูง ปลดล็อกบทถัดไปพร้อมโจทย์ท้าทาย"
          : "ผ่านเกณฑ์ความรอบรู้ 80% สามารถเข้าสู่บทเรียนถัดไปได้"
      };
    }

    return {
      status: attemptCount === 1 ? "NOT_MASTERED" : "NOT_MASTERED_REPEAT",
      isUnlockedNext: false,
      nextDifficulty: 1,
      remedialLevel: attemptCount === 1 ? "BASIC" : "INTENSIVE",
      targetConcepts: wrongConceptCodes,
      message: "ยังไม่ผ่านเกณฑ์ 80% กรุณาศึกษาเนื้อหาซ่อมเสริมในหัวข้อที่ตอบผิดก่อนทำแบบทดสอบซ้ำ"
    };
  }
}
module.exports = new AdaptiveEngine(80);