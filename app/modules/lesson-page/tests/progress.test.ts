import { describe, it, expect, beforeEach, vi } from "vitest";
import * as schema from "~/db/schema";
import { createTestDb, type TestDb } from "~/test/setup";
import { seedLesson } from "./fixtures";

let testDb: TestDb;
vi.mock("~/db", () => ({
  get db() {
    return testDb;
  },
}));

const { calculateWatchProgress } = await import("../progress.server");

describe("calculateWatchProgress", () => {
  let userId: number;
  let lessonId: number;

  function watchTo(positionSeconds: number) {
    testDb
      .insert(schema.videoWatchEvents)
      .values({ userId, lessonId, eventType: "progress", positionSeconds })
      .run();
  }

  beforeEach(() => {
    testDb = createTestDb();
    const { user, lesson } = seedLesson(testDb);
    userId = user.id;
    lessonId = lesson.id;
  });

  it("is zero before the Student has watched anything", () => {
    expect(calculateWatchProgress(userId, lessonId, 600)).toBe(0);
  });

  it("is zero for a video with no duration", () => {
    watchTo(30);
    expect(calculateWatchProgress(userId, lessonId, 0)).toBe(0);
  });

  it("is the furthest position reached, as a rounded percentage", () => {
    watchTo(100);
    watchTo(301);
    watchTo(50);
    expect(calculateWatchProgress(userId, lessonId, 600)).toBe(50);
  });

  it("never goes over 100", () => {
    watchTo(700);
    expect(calculateWatchProgress(userId, lessonId, 600)).toBe(100);
  });
});
