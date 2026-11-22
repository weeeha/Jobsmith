export const STAGE_KINDS = [
  { kind: "saved", columnTitle: "Saved", defaultLabel: "Saved" },
  { kind: "applied", columnTitle: "Applied", defaultLabel: "Applied" },
  { kind: "recruiter_screen", columnTitle: "Recruiter", defaultLabel: "Recruiter screen" },
  { kind: "hiring_manager", columnTitle: "Hiring manager", defaultLabel: "Hiring manager" },
  { kind: "portfolio_case", columnTitle: "Portfolio / case", defaultLabel: "Portfolio review" },
  { kind: "panel_final", columnTitle: "Panel / final", defaultLabel: "Panel" },
  { kind: "offer", columnTitle: "Offer", defaultLabel: "Offer" },
] as const satisfies readonly { kind: string; columnTitle: string; defaultLabel: string }[];

export type StageKind = (typeof STAGE_KINDS)[number]["kind"];

// The kinds and their order stay in code; a pack only names them.
export const STAGE_KIND_LIST = STAGE_KINDS.map((s) => s.kind) as readonly StageKind[] as readonly [
  StageKind,
  ...StageKind[],
];
export const FIXED_KINDS = ["saved", "applied", "offer"] as const satisfies readonly StageKind[];
export const MIDDLE_KINDS = [
  "recruiter_screen",
  "hiring_manager",
  "portfolio_case",
  "panel_final",
] as const satisfies readonly StageKind[];
export type MiddleKind = (typeof MIDDLE_KINDS)[number];
