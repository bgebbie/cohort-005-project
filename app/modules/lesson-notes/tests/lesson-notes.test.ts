import { describe, it, expect } from "vitest";
import { describeNoteDraft } from "../index";
import { MAX_NOTE_LENGTH } from "~/lib/notes";

describe("describeNoteDraft", () => {
  it("allows saving a first note", () => {
    expect(describeNoteDraft("Generics are like parameters", null)).toEqual({
      length: 28,
      maxLength: MAX_NOTE_LENGTH,
      tooLong: false,
      empty: false,
      unsaved: true,
      canSave: true,
    });
  });

  it("does not allow saving an empty box", () => {
    const draft = describeNoteDraft("", null);
    expect(draft.empty).toBe(true);
    expect(draft.unsaved).toBe(false);
    expect(draft.canSave).toBe(false);
  });

  it("treats whitespace alone as empty", () => {
    const draft = describeNoteDraft("   \n  ", null);
    expect(draft.length).toBe(0);
    expect(draft.empty).toBe(true);
    expect(draft.canSave).toBe(false);
  });

  it("has nothing to save when the draft matches the saved note", () => {
    const draft = describeNoteDraft("Saved text", "Saved text");
    expect(draft.unsaved).toBe(false);
    expect(draft.canSave).toBe(false);
  });

  it("ignores surrounding whitespace when comparing with the saved note", () => {
    expect(describeNoteDraft("  Saved text\n", "Saved text").unsaved).toBe(
      false
    );
  });

  it("allows saving an edit to the saved note", () => {
    const draft = describeNoteDraft("Saved text, edited", "Saved text");
    expect(draft.unsaved).toBe(true);
    expect(draft.canSave).toBe(true);
  });

  it("allows a note at exactly the limit", () => {
    const draft = describeNoteDraft("a".repeat(MAX_NOTE_LENGTH), null);
    expect(draft.length).toBe(MAX_NOTE_LENGTH);
    expect(draft.tooLong).toBe(false);
    expect(draft.canSave).toBe(true);
  });

  it("does not allow a note over the limit", () => {
    const draft = describeNoteDraft("a".repeat(MAX_NOTE_LENGTH + 1), null);
    expect(draft.tooLong).toBe(true);
    expect(draft.canSave).toBe(false);
  });

  it("counts only the trimmed text towards the limit", () => {
    const draft = describeNoteDraft(`  ${"a".repeat(MAX_NOTE_LENGTH)}  `, null);
    expect(draft.length).toBe(MAX_NOTE_LENGTH);
    expect(draft.tooLong).toBe(false);
  });
});
