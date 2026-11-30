class Question {
  constructor({ id, conceptId, difficulty, questionText, choices, correctAnswer, explanation }) {
    this.id = id;
    this.conceptId = conceptId;
    this.difficulty = difficulty;
    this.questionText = questionText;
    this.choices = choices;
    this.correctAnswer = correctAnswer;
    this.explanation = explanation;
  }
  checkAnswer(userAnswer) {
    return this.correctAnswer === userAnswer;
  }
}
module.exports = Question;