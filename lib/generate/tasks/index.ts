import type { WriteTask } from "@/lib/generate/values";
import { coverLetterTask } from "./cover-letter";
import { fitBriefTask } from "./fit-brief";
import { questionBankTask } from "./question-bank";
import { tailoredCvTask } from "./tailored-cv";
import type { TaskSpec } from "./types";

// The one list of write tasks. Each spec has its own input type; callers that
// build the inputs from the database go through `loadGenerationInputs`, which
// returns the right shape for the task, so the registry hides the type.
export const WRITE_TASKS: Record<WriteTask, TaskSpec<never>> = {
  fit_brief: fitBriefTask as TaskSpec<never>,
  tailored_cv: tailoredCvTask as TaskSpec<never>,
  cover_letter: coverLetterTask as TaskSpec<never>,
  question_bank: questionBankTask as TaskSpec<never>,
};

export function taskSpecFor(task: WriteTask): TaskSpec<never> {
  return WRITE_TASKS[task];
}
