const test = require("node:test");
const assert = require("node:assert/strict");
const {
  calculateKnowledgePercentage,
  evaluatePretestRules,
  evaluatePosttestPassRules,
  buildReviewRecommendations,
} = require("../src/services/adaptive.service");

test("UC-15: Knowledge Level Calculation prevents division by zero and calculates accurately", () => {
  assert.equal(calculateKnowledgePercentage(0, 0), null);
  assert.equal(calculateKnowledgePercentage(8, 10), 80);
  assert.equal(calculateKnowledgePercentage(4, 10), 40);
  assert.equal(calculateKnowledgePercentage(2, 3), 66.67);
});

test("UC-18 Rule 1: Pre-test finds first chapter < 80% as starting lesson", () => {
  const lessons = [
    { id: 1, order_index: 1, title: "Chapter 1" },
    { id: 2, order_index: 2, title: "Chapter 2" },
    { id: 3, order_index: 3, title: "Chapter 3" },
    { id: 4, order_index: 4, title: "Chapter 4" },
  ];
  const scores = [
    { lesson_id: 1, percentage: 90 },
    { lesson_id: 2, percentage: 60 },
    { lesson_id: 3, percentage: 50 },
    { lesson_id: 4, percentage: 80 },
  ];

  const result = evaluatePretestRules(lessons, scores);
  assert.equal(result.starting_lesson_id, 2);
  assert.equal(result.recommend_bank, false);
  assert.equal(result.items[0].status, "PASSED_PRETEST");
  assert.equal(result.items[1].status, "CURRENT_START");
  assert.equal(result.items[2].status, "LOCKED");
});

test("UC-18 Rule 1: Pre-test >= 80% across all chapters unlocks all and recommends Question Bank", () => {
  const lessons = [
    { id: 1, order_index: 1, title: "Chapter 1" },
    { id: 2, order_index: 2, title: "Chapter 2" },
  ];
  const scores = [
    { lesson_id: 1, percentage: 80 },
    { lesson_id: 2, percentage: 100 },
  ];

  const result = evaluatePretestRules(lessons, scores);
  assert.equal(result.recommend_bank, true);
  assert.ok(result.items.every((i) => i.unlocked === true));
});

test("UC-17 Rule 4 & 5: Post-test requires both score >= 80% AND all lesson topics >= 50%", () => {
  const passCase = evaluatePosttestPassRules(85, [
    { tag_name: "Class", knowledge_level: 80 },
    { tag_name: "Object", knowledge_level: 50 },
  ]);
  assert.equal(passCase.passed, true);

  const failTopicCase = evaluatePosttestPassRules(90, [
    { tag_name: "Class", knowledge_level: 90 },
    { tag_name: "Object", knowledge_level: 40 },
  ]);
  assert.equal(failTopicCase.passed, false);
  assert.equal(failTopicCase.weakTopics.length, 1);

  const failScoreCase = evaluatePosttestPassRules(70, [
    { tag_name: "Class", knowledge_level: 80 },
  ]);
  assert.equal(failScoreCase.passed, false);
});

test("UC-16: Review recommendation orders weak topics (< 50%) from lowest to highest", () => {
  const records = [
    { knowledge_tag_id: 1, tag_name: "Class", knowledge_level: 90, total_attempts: 10, correct_attempts: 9 },
    { knowledge_tag_id: 2, tag_name: "Object", knowledge_level: 40, total_attempts: 10, correct_attempts: 4 },
    { knowledge_tag_id: 4, tag_name: "Encapsulation", knowledge_level: 70, total_attempts: 10, correct_attempts: 7 },
    { knowledge_tag_id: 3, tag_name: "Inheritance", knowledge_level: 45, total_attempts: 20, correct_attempts: 9 },
  ];
  const recs = buildReviewRecommendations(records, []);
  assert.equal(recs.length, 2);
  assert.equal(recs[0].tag_name, "Object");
  assert.equal(recs[1].tag_name, "Inheritance");
});
