export const GENERATION_TASKS = [
  "extract_resume",
  "fit_brief",
  "tailored_cv",
  "cover_letter",
  "question_bank",
] as const;
export type GenerationTask = (typeof GENERATION_TASKS)[number];
export type WriteTask = Exclude<GenerationTask, "extract_resume">;
export const WRITE_TASK_VALUES = ["fit_brief", "tailored_cv", "cover_letter", "question_bank"] as const satisfies readonly WriteTask[];

export const GENERATION_STATUSES = ["running", "done", "failed"] as const;
export type GenerationStatus = (typeof GENERATION_STATUSES)[number];

export type StartError =
  | "ai_off"
  | "no_resume"
  | "no_posting"
  | "busy"
  | "suspended"
  | "terms_required"
  | "no_credits"
  | "cap_task_day"
  | "cap_day"
  | "cap_global"
  | "quota_storage"
  | "not_found"
  | "invalid";

export type RunErrorCode =
  | "ai_timeout"
  | "ai_bad_output"
  | "ai_truncated"
  | "ai_error"
  | "gen_no_questions"
  | "gen_stalled";

export type GenWarning = {
  code: "cv_company_not_in_resume" | "letter_too_long" | "letter_banned_phrase";
  detail: string;
};

export const MAX_RUNNING_PER_USER = 2;
export const STALE_RUN_MS = 6 * 60_000;
// Equals FIT_POLL_MS in lib/fit/card.ts; a unit test pins the two together.
export const GENERATION_POLL_MS = 3_000;
export const GENERATION_POLL_MAX = 110;
export const NOTE_MAX = 500;

export const ARTIFACT_KEYS = {
  fit_brief: "fit-brief",
  tailored_cv: "cv",
  cover_letter: "cover-letter",
} as const;

// The longest key the bridge accepts is 100 characters; "questions-" takes 10.
const QUESTIONS_PREFIX = "questions-";
const KEY_MAX = 100;

/** A stage label as a key part: lower case, runs of other characters become one hyphen. */
export function stageLabelSlug(label: string): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, KEY_MAX - QUESTIONS_PREFIX.length)
    .replace(/-+$/g, "");
  return slug === "" ? "stage" : slug;
}

export function questionBankKey(stageLabel: string): string {
  return `${QUESTIONS_PREFIX}${stageLabelSlug(stageLabel)}`;
}
