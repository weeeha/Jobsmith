// The kinds and their order stay in code; a pack only names them.
export const STAGE_KIND_LIST = [
  "saved",
  "applied",
  "recruiter_screen",
  "hiring_manager",
  "portfolio_case",
  "panel_final",
  "offer",
] as const;
export type StageKind = (typeof STAGE_KIND_LIST)[number];
export const FIXED_KINDS = ["saved", "applied", "offer"] as const satisfies readonly StageKind[];
export const MIDDLE_KINDS = [
  "recruiter_screen",
  "hiring_manager",
  "portfolio_case",
  "panel_final",
] as const satisfies readonly StageKind[];
export type MiddleKind = (typeof MIDDLE_KINDS)[number];
