// One plain sentence per code a debrief function can return, so a screen never
// shows a raw code. No exclamation marks.
export const DEBRIEF_MESSAGES = {
  not_found: "That debrief no longer exists.",
  suggestion_gone: "This suggestion no longer exists.",
  not_debrief: "Only a debrief can be deleted here.",
  artifact_not_found: "The document for this debrief no longer exists.",
  stage_not_found: "That interview no longer exists.",
  stage_not_allowed: "A debrief can only follow an interview round.",
  stage_required: "Choose which interview this was before you apply.",
  empty: "Fill in the form or paste some text first.",
  too_large: "That is too long to save. Cut it to under 1 MB.",
  invalid: "Something in that does not fit. Check it and try again.",
  already_applied: "That change was already applied.",
  stage_gone: "The stage was removed.",
  closed: "The job is closed.",
  bank_gone: "The bank was removed.",
} as const;

export type DebriefCode = keyof typeof DEBRIEF_MESSAGES;

export const DEBRIEF_FALLBACK_MESSAGE = "Something went wrong. Try again.";

export function debriefMessageFor(code: string): string {
  return Object.hasOwn(DEBRIEF_MESSAGES, code)
    ? DEBRIEF_MESSAGES[code as DebriefCode]
    : DEBRIEF_FALLBACK_MESSAGE;
}
