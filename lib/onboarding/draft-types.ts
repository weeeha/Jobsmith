import type { SeniorityValue } from "@/lib/preferences/schema";
import type { WorkMode } from "@/lib/pipeline/values";

export type ResumeSuggestions = {
  titles: string[];
  seniority: SeniorityValue[];
  locations: string[];
  workModes: WorkMode[];
};

export type DraftReason = "ai_off" | "ai_failed" | "coverage" | "no_credits";

// The reviewable result of reading an upload. It lives in the `output` column of
// an extract_resume generation row until saved, discarded or 24 hours old.
export type ResumeDraft = {
  // What the file parser produced. Always kept, so the user can fall back to it.
  extractedText: string;
  // The model's cleaned-up markdown, or null when no model ran or it failed.
  cleanedMd: string | null;
  headline: string | null;
  suggestions: ResumeSuggestions;
  // Which of the two texts the editor opens with.
  shown: "cleaned" | "extracted";
  // Why the extracted text is shown, when it is.
  reason: DraftReason | null;
  // Share of the source's words found in the cleaned text; null with no model run.
  coverage: number | null;
};

export const EMPTY_SUGGESTIONS: ResumeSuggestions = {
  titles: [],
  seniority: [],
  locations: [],
  workModes: [],
};
