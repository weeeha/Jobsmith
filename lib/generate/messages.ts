import { refusalMessage } from "@/lib/credits/refusal";
import type { RunErrorCode, StartError } from "./values";

// Plain sentences that end with how to continue. No exclamation marks.
export const START_MESSAGES: Record<StartError, string> = {
  ai_off: "Writing is not set up on this copy. Ask whoever runs it to turn on an AI provider.",
  no_resume: "Add your resume in Settings, then try again.",
  no_posting: "Add the job posting first, then try again.",
  busy: "Two documents are already being written. Wait for one to finish, then try again.",
  suspended: refusalMessage("suspended"),
  terms_required: "Accept the terms and verify your email address, then try again.",
  // The five meter codes and the storage code share their words with every other
  // refusal (lib/credits/refusal.ts).
  no_credits: refusalMessage("no_credits"),
  cap_task_day: refusalMessage("cap_task_day"),
  cap_day: refusalMessage("cap_day"),
  cap_global: refusalMessage("cap_global"),
  quota_storage: refusalMessage("quota_storage"),
  not_found: "This job no longer exists. Go back to the board and pick another.",
  invalid: "Check the request, then try again.",
};

export const RUN_MESSAGES: Record<RunErrorCode, string> = {
  ai_timeout: "The model took too long to answer. Try again.",
  ai_bad_output: "The model's answer was not the document we asked for. Try again.",
  ai_truncated: "The document was cut off before it finished. Try again.",
  ai_error: "The model could not be reached. Try again in a minute.",
  gen_no_questions: "The model did not return enough questions. Try again.",
  gen_stalled: "This run stopped before it finished. Try again.",
};
