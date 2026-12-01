import type { WriteTask } from "./values";

export const TASK_WORDS: Record<WriteTask, string> = {
  fit_brief: "fit brief",
  tailored_cv: "CV",
  cover_letter: "cover letter",
  question_bank: "question bank",
};

const day = (date: Date) =>
  date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/**
 * The one line that says what a run will read, for example "Your resume, the
 * posting captured 3 Oct, Fit brief version 2". The model gets nothing else.
 */
export function describeInputs(input: {
  task: WriteTask;
  hasResume: boolean;
  postingCapturedAt: Date | null;
  fitBrief: { version: number } | null;
  stageLabel: string | null;
}): string {
  const parts: string[] = [];
  if (input.hasResume) parts.push("Your resume");
  parts.push(input.postingCapturedAt ? `the posting captured ${day(input.postingCapturedAt)}` : "the posting");
  if (input.fitBrief && input.task !== "fit_brief") parts.push(`Fit brief version ${input.fitBrief.version}`);
  if (input.task === "question_bank" && input.stageLabel) parts.push(`the ${input.stageLabel} stage`);
  return parts.join(", ");
}
