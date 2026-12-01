// The ways to look at the same set of jobs. Each view is its own page under
// /board, so the Board keeps its address, its `?view=closed` switch and its
// `?add=1` landing. A later view (Timeline, List, Map) is one more entry here
// and one more page; the switch draws only the views that exist.

export type JobViewId = "board" | "table" | "calendar";

export type JobView = {
  id: JobViewId;
  label: string;
  path: "/board" | "/board/table" | "/board/calendar";
  /** The one-line hint under the "Jobs" title. */
  hint: string;
};

export const JOB_VIEWS: readonly JobView[] = [
  // The Board's hint names its own key range, which depends on the active
  // pack's stages; the page fills it in (see boardHint).
  { id: "board", label: "Board", path: "/board", hint: "" },
  { id: "table", label: "Table", path: "/board/table", hint: "Select a column name to sort. Enter opens the job." },
  { id: "calendar", label: "Calendar", path: "/board/calendar", hint: "Calls, follow-ups and next actions." },
];

export function boardHint(stageCount: number): string {
  return `Keys 1 to ${stageCount} move the focused job. C closes it.`;
}

/** Which jobs a view shows: the Board's own Active and Closed switch. */
export type JobSet = "active" | "closed";

export function jobSetFrom(value: string | string[] | undefined): JobSet {
  return value === "closed" ? "closed" : "active";
}

/** A view's address, keeping the Active or Closed choice when moving between views. */
export function viewHref(path: JobView["path"], set: JobSet): string {
  return set === "closed" ? `${path}?view=closed` : path;
}

/** Every page that lists jobs, for revalidating after a job changes. */
export const JOB_VIEW_PATHS: readonly string[] = JOB_VIEWS.map((view) => view.path);
