class AssessmentResult {
  constructor(totalQuestions, correctCount, wrongConceptCodes) {
    this.totalQuestions = totalQuestions;
    this.correctCount = correctCount;
    this.scorePercent = totalQuestions > 0 ? Number(((correctCount / totalQuestions) * 100).toFixed(2)) : 0;
    this.wrongConceptCodes = [...new Set(wrongConceptCodes)];
  }
  isPassed(threshold = 80) {
    return this.scorePercent >= threshold;
  }
}
module.exports = AssessmentResult;