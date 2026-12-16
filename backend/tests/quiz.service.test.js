const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveCorrectKey, formatOptions, isValidOptionKey } = require("../src/services/quiz.service");

const q = (correctAnswer, choices = ["public", "private", "protected", "static"]) => ({
  questionData: { choices },
  correctAnswer,
});

test("resolveCorrectKey: choice text (imported {answer: text} shape)", () => {
  assert.equal(resolveCorrectKey(q({ answer: "private" })), "B");
  assert.equal(resolveCorrectKey(q({ answer: "static" })), "D");
  assert.equal(resolveCorrectKey(q("protected")), "C");
});

test("resolveCorrectKey: letter, any case", () => {
  assert.equal(resolveCorrectKey(q({ answer: "A" })), "A");
  assert.equal(resolveCorrectKey(q({ answer: "c" })), "C");
  assert.equal(resolveCorrectKey(q("D")), "D");
});

test("resolveCorrectKey: 0-based index as number or string", () => {
  assert.equal(resolveCorrectKey(q({ answer: 0 })), "A");
  assert.equal(resolveCorrectKey(q({ answer: "3" })), "D");
  assert.equal(resolveCorrectKey(q(1)), "B");
});

test("resolveCorrectKey: choice text beats letter/index when a choice equals them", () => {
  assert.equal(resolveCorrectKey(q({ answer: "A" }, ["B", "A", "C"])), "B");
  assert.equal(resolveCorrectKey(q({ answer: "1" }, ["0", "2", "1"])), "C");
});

test("resolveCorrectKey: loose text match ignores case and extra spaces", () => {
  assert.equal(resolveCorrectKey(q({ answer: "  Getter   method " }, ["Constructor", "Getter Method"])), "B");
});

test("resolveCorrectKey: unresolvable answers return null", () => {
  assert.equal(resolveCorrectKey(q({ answer: "final" })), null);
  assert.equal(resolveCorrectKey(q({ answer: "E" })), null);
  assert.equal(resolveCorrectKey(q({ answer: 9 })), null);
  assert.equal(resolveCorrectKey(q(null)), null);
  assert.equal(resolveCorrectKey({ questionData: null, correctAnswer: { answer: "A" } }), null);
});

test("formatOptions and isValidOptionKey follow the choices", () => {
  const question = q({ answer: "private" }, ["x", "y"]);
  assert.deepEqual(formatOptions(question), [
    { option_key: "A", option_text: "x" },
    { option_key: "B", option_text: "y" },
  ]);
  assert.equal(isValidOptionKey(question, "b"), true);
  assert.equal(isValidOptionKey(question, "C"), false);
  assert.equal(isValidOptionKey(question, 1), false);
});
