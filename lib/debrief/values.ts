// Value lists the debrief tables' check constraints are built from, so a
// value cannot be added to a list without the migration that allows it.
export const DEBRIEF_INPUTS = ["form", "text", "audio", "push"] as const;
export const DEBRIEF_ANALYZERS = ["parser", "model"] as const;
export const DEBRIEF_STATUSES = ["uploading", "transcribing", "ready", "analyzing", "failed"] as const;
export const SUGGESTION_KINDS = ["asked", "library", "follow_up", "outcome", "pipeline"] as const;
export const SUGGESTION_ANALYZERS = ["form", "parser", "model"] as const;
export const SUGGESTION_STATUSES = ["pending", "accepted", "rejected", "superseded"] as const;
export const SUGGESTION_WARNINGS = ["quote_not_found", "low_match", "date_out_of_range", "unknown_value"] as const;
export const APPLY_ERRORS = ["stage_gone", "closed", "bank_gone", "invalid"] as const;
export const ASK_OUTCOMES = ["held", "wobbled", "missed", "unclear"] as const;

export type DebriefInput = (typeof DEBRIEF_INPUTS)[number];
export type DebriefAnalyzer = (typeof DEBRIEF_ANALYZERS)[number];
export type DebriefStatus = (typeof DEBRIEF_STATUSES)[number];
export type SuggestionKind = (typeof SUGGESTION_KINDS)[number];
export type SuggestionAnalyzer = (typeof SUGGESTION_ANALYZERS)[number];
export type SuggestionStatus = (typeof SUGGESTION_STATUSES)[number];
export type SuggestionWarning = (typeof SUGGESTION_WARNINGS)[number];
export type ApplyError = (typeof APPLY_ERRORS)[number];
export type AskOutcome = (typeof ASK_OUTCOMES)[number];

export type { MarkLevel } from "@/lib/prep/values";
export type NextKind = "next_round" | "waiting" | "rejected" | "withdrawn";

export const QUOTE_MAX_CHARS = 240;
export const ASKED_TEXT_MAX = 300;
export const MAX_DEBRIEF_TEXT_BYTES = 1_048_576;
export const MAX_FOLLOW_UPS_FORM = 6;
export const ASKED_BANK_KEY = "asked-questions";
export const ASKED_BANK_TITLE = "Questions asked in interviews";
export const INTERVIEW_KINDS = ["recruiter_screen", "hiring_manager", "portfolio_case", "panel_final"] as const;

// How a version of a debrief document arrived; ingest records it, the hooks pick it.
export type DebriefVia = "form" | "paste" | "transcript" | "push" | "edit";

export type ApplyCounts = {
  marks: number;
  asked: number;
  newQuestions: number;
  library: number;
  followUps: number;
  notes: number;
  moves: number;
  closes: number;
};

export type ApplyOutcome = {
  counts: ApplyCounts;
  skipped: { suggestionId: string; code: ApplyError }[];
  nextActionSet: boolean;
  added: { bankKey: string; number: number; questionKey: string }[];
};
