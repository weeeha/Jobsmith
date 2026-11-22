import type { RunErrorCode, StartError } from "./values";

// Plain sentences that end with how to continue. No exclamation marks.
export const START_MESSAGES: Record<StartError, string> = {
  ai_off: "Writing is not set up on this copy. Ask whoever runs it to turn on an AI provider.",
  no_resume: "Add your resume in Settings, then try again.",
  no_posting: "Add the job posting first, then try again.",
  busy: "Two documents are already being written. Wait for one to finish, then try again.",
  suspended: "Writing is paused for this account. Contact support to continue.",
  terms_required: "Accept the terms and verify your email address, then try again.",
  no_credits: "You are out of credits. Upgrade or wait for your credits to renew, then try again.",
  cap_task_day: "You have reached today's limit for this kind of document. Try again tomorrow.",
  cap_day: "You have reached today's limit. Try again tomorrow.",
  cap_global: "Writing is paused for everyone until 00:00 UTC. Try again then.",
  quota_storage: "Your storage is full. Delete something you no longer need, then try again.",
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
