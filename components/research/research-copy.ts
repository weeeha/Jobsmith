// Copy for the research refresh surfaces. The strings the spec or the plan's
// Contract fixes are exact; the rest is proposed and listed in the Milestone 23
// decisions file.
export const RESEARCH_COPY = {
  panelSummary: (version: number) => `What changed in version ${version}`,
  seeWhatChanged: "See what changed",
  nothingNew: "Nothing new that the app can list.",
} as const;

// Refresh dialog and notice. Fixed by the spec or the plan Contract: "Request a
// refresh", "Copy refresh prompt", "Paste a new version", "Refresh requested
// <date>", "Applied to the latest version, N.", "Copied". Proposed, to be read
// by the owner: the rest.
export const REFRESH_COPY = {
  trigger: "Refresh",
  triggerLabel: (title: string) => `Refresh ${title}`,
  dialogTitle: (title: string) => `Refresh ${title}`,
  dialogIntro: "Ask for a new version of this document. Add a note for what to look at.",
  noteLabel: "Note (optional)",
  noteCount: (n: number, max: number) => `${n} / ${max} characters`,
  request: "Request a refresh",
  copyPrompt: "Copy refresh prompt",
  paste: "Paste a new version",
  writeNew: "Write a new version",
  announceWriting: "Writing your fit brief.",
  close: "Close",
  requested: "Refresh requested",
  cancel: "Cancel",
  cancelLabel: "Cancel refresh request",
  appliedToLatest: (version: number) => `Applied to the latest version, ${version}.`,
  announceRequested: "Refresh requested.",
  announceCanceled: "Refresh request canceled.",
  announceCopied: "Copied.",
  copyFailed: "Could not copy. Try again.",
  cancelFailed: "Could not cancel the request.",
  failed: "Something went wrong. Try again.",
} as const;
