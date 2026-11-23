export type FitReadiness = "ready" | "ai_off" | "no_posting" | "no_resume" | "out_of_credits";

const isBlank = (value: string | null): boolean => value === null || value.trim() === "";

// Checked in this order, so the message names the first thing to fix.
export function fitReadiness(input: {
  aiOn: boolean;
  postingMd: string | null;
  resumeMd: string | null;
  outOfCredits?: boolean;
}): FitReadiness {
  if (!input.aiOn) return "ai_off";
  if (isBlank(input.postingMd)) return "no_posting";
  if (isBlank(input.resumeMd)) return "no_resume";
  if (input.outOfCredits) return "out_of_credits";
  return "ready";
}
