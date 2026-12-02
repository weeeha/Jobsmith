// The job page's tabs, in order. The page, the tab strip and the link crawl
// all read this list.
export const JOB_TAB_IDS = ["overview", "research", "people", "documents", "communications", "timeline", "prep"] as const;
export type JobTabId = (typeof JOB_TAB_IDS)[number];

export const JOB_TAB_LABELS: Record<JobTabId, string> = {
  overview: "Overview",
  research: "Research",
  people: "People",
  documents: "Documents",
  communications: "Communications",
  timeline: "Timeline",
  prep: "Prep",
};

export function resolveJobTab(value: string | string[] | undefined): JobTabId {
  return typeof value === "string" && (JOB_TAB_IDS as readonly string[]).includes(value) ? (value as JobTabId) : "overview";
}
