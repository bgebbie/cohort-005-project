import * as schema from "~/db/schema";
import { seedBaseData, type TestDb } from "~/test/setup";

/**
 * A published course with one module and one lesson. Quiz authoring and
 * video tracking live outside this module, so their rows are inserted here.
 */
export function seedLesson(testDb: TestDb) {
  const base = seedBaseData(testDb);
  const mod = testDb
    .insert(schema.modules)
    .values({ courseId: base.course.id, title: "Basics", position: 1 })
    .returning()
    .get();
  const lesson = testDb
    .insert(schema.lessons)
    .values({ moduleId: mod.id, title: "Types", position: 1 })
    .returning()
    .get();
  return { ...base, lesson };
}

export function addQuestion(
  testDb: TestDb,
  quizId: number,
  { position, type }: { position: number; type: schema.QuestionType }
) {
  const question = testDb
    .insert(schema.quizQuestions)
    .values({
      quizId,
      questionText: `Question ${position}`,
      questionType: type,
      position,
    })
    .returning()
    .get();
  const [right, wrong] = [true, false].map((isCorrect) =>
    testDb
      .insert(schema.quizOptions)
      .values({
        questionId: question.id,
        optionText: isCorrect ? "Right" : "Wrong",
        isCorrect,
      })
      .returning()
      .get()
  );
  return { id: question.id, right: right.id, wrong: wrong.id };
}
