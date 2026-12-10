// What each metered task costs and how much of it one account may run in a day.
// The numbers are the owner's proposal and may change before launch; every
// reader goes through this file, so changing a price touches nothing else.
export const METERED_TASKS = [
  "extract_posting",
  "score_fit",
  "extract_resume",
  "fit_brief",
  "cover_letter",
  "tailored_cv",
  "question_bank",
  "tts",
  "chat",
] as const;
export type MeteredTask = (typeof METERED_TASKS)[number];

export const TASK_COSTS: Record<Exclude<MeteredTask, "tts">, number> = {
  extract_posting: 1,
  score_fit: 1,
  extract_resume: 3,
  fit_brief: 4,
  cover_letter: 3,
  tailored_cv: 6,
  question_bank: 12,
  // One message to the chat panel, however many tools it calls.
  chat: 1,
};

export const TTS_CREDITS_PER_1000_CHARS = 3;

// tts is measured in characters, the others in runs.
export const TASK_DAILY_CAPS: Record<MeteredTask, number> = {
  extract_posting: 60,
  score_fit: 60,
  extract_resume: 5,
  fit_brief: 20,
  cover_letter: 15,
  tailored_cv: 15,
  question_bank: 8,
  tts: 120_000,
  chat: 100,
};

export const DEFAULT_GLOBAL_DAILY_CAP = 20_000;
export const GLOBAL_ALERT_FRACTION = 0.8;

/** Credits for one run; for tts, the characters to be spoken rounded up to a thousand's share. */
export function costOf(task: MeteredTask, units?: number): number {
  if (task === "tts") {
    if (units === undefined) throw new Error("costOf(tts) needs the number of characters.");
    return Math.ceil((units * TTS_CREDITS_PER_1000_CHARS) / 1000);
  }
  return TASK_COSTS[task];
}
