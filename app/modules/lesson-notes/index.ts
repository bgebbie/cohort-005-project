import { describeDraft, type NoteDraft } from "./lib/draft";

export type { NoteDraft };

/**
 * What the note editor on the Lesson page shows for the text in the box:
 * the character count against the limit, whether it has unsaved changes,
 * and whether Save is allowed. `savedBody` is the Student's saved Note, or
 * null when they have not written one.
 */
export function describeNoteDraft(
  draft: string,
  savedBody: string | null
): NoteDraft {
  return describeDraft(draft, savedBody);
}
