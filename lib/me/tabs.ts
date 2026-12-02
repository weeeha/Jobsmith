// The Me page's tabs, in order. The page and the tab strip both read this list.
export const ME_TAB_IDS = ["profile", "skills", "strengths"] as const;
export type MeTabId = (typeof ME_TAB_IDS)[number];

export const ME_TAB_LABELS: Record<MeTabId, string> = {
  profile: "Profile",
  skills: "Skills",
  strengths: "Strengths and gaps",
};

export function resolveMeTab(value: string | string[] | undefined): MeTabId {
  return typeof value === "string" && (ME_TAB_IDS as readonly string[]).includes(value) ? (value as MeTabId) : "profile";
}
