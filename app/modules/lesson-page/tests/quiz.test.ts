import { describe, it, expect, beforeEach, vi } from "vitest";
import * as schema from "~/db/schema";
import { createTestDb, type TestDb } from "~/test/setup";
import { addQuestion, seedLesson } from "./fixtures";

let testDb: TestDb;
vi.mock("~/db", () => ({
  get db() {
    return testDb;
  },
}));

const { calculateGrade, computeResult, getBestAttempt, getLessonQuiz } =
  await import("../quiz.server");

describe("calculateGrade", () => {
  it.each([
    [1, "A"],
    [0.9, "A"],
    [0.89, "B"],
    [0.8, "B"],
    [0.79, "C"],
    [0.7, "C"],
    [0.69, "D"],
    [0.6, "D"],
    [0.59, "F"],
    [0, "F"],
  ])("grades a score of %s as %s", (score, grade) => {
    expect(calculateGrade(score)).toBe(grade);
  });
});

describe("computeResult", () => {
  let userId: number;
  let quizId: number;

  beforeEach(() => {
    testDb = createTestDb();
    const { user, lesson } = seedLesson(testDb);
    userId = user.id;
    quizId = testDb
      .insert(schema.quizzes)
      .values({ lessonId: lesson.id, title: "Check", passingScore: 0.7 })
      .returning()
      .get().id;
  });

  it("returns null for a quiz that does not exist", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(computeResult(userId, quizId + 1, {})).toBeNull();
  });

  it("marks each answer against the correct option and records the attempt", () => {
    const mc = addQuestion(testDb, quizId, {
      position: 1,
      type: schema.QuestionType.MultipleChoice,
    });
    const tf = addQuestion(testDb, quizId, {
      position: 2,
      type: schema.QuestionType.TrueFalse,
    });

    const result = computeResult(userId, quizId, {
      [mc.id]: mc.right,
      [tf.id]: tf.wrong,
    });

    expect(result).toMatchObject({
      score: 0.5,
      passed: false,
      grade: "F",
      totalCorrect: 1,
      totalQuestions: 2,
      questionResults: [
        {
          questionId: mc.id,
          correct: true,
          selectedOptionId: mc.right,
          correctOptionId: mc.right,
        },
        {
          questionId: tf.id,
          correct: false,
          selectedOptionId: tf.wrong,
          correctOptionId: tf.right,
        },
      ],
    });
    expect(getBestAttempt(userId, quizId)).toMatchObject({
      score: 0.5,
      passed: false,
    });
  });

  it("counts an unanswered question as wrong and saves no answer for it", () => {
    const answered = addQuestion(testDb, quizId, {
      position: 1,
      type: schema.QuestionType.TrueFalse,
    });
    const skipped = addQuestion(testDb, quizId, {
      position: 2,
      type: schema.QuestionType.TrueFalse,
    });

    const result = computeResult(userId, quizId, {
      [answered.id]: answered.right,
    });

    expect(result?.questionResults[1]).toEqual({
      questionId: skipped.id,
      correct: false,
      selectedOptionId: null,
      correctOptionId: null,
    });
    expect(testDb.select().from(schema.quizAnswers).all()).toHaveLength(1);
  });

  it("passes a quiz with every answer right", () => {
    const q = addQuestion(testDb, quizId, {
      position: 1,
      type: schema.QuestionType.MultipleChoice,
    });

    const result = computeResult(userId, quizId, { [q.id]: q.right });

    expect(result).toMatchObject({ score: 1, passed: true, grade: "A" });
  });

  it("scores a quiz with no questions as zero", () => {
    expect(computeResult(userId, quizId, {})).toMatchObject({
      score: 0,
      passed: false,
      totalQuestions: 0,
    });
  });
});

describe("getLessonQuiz", () => {
  it("finds a quiz only through the lesson it belongs to", () => {
    testDb = createTestDb();
    const { lesson } = seedLesson(testDb);
    const quiz = testDb
      .insert(schema.quizzes)
      .values({ lessonId: lesson.id, title: "Check", passingScore: 0.7 })
      .returning()
      .get();

    expect(getLessonQuiz(lesson.id, quiz.id)?.id).toBe(quiz.id);
    expect(getLessonQuiz(lesson.id + 1, quiz.id)).toBeUndefined();
    expect(getLessonQuiz(lesson.id, quiz.id + 1)).toBeUndefined();
  });
});
