import { FETCH_FAILURES } from "@/lib/intake/fetch-failures";
import { UNSUPPORTED_CODES, type ScanErrorCode, type UnsupportedCode } from "./values";

// Copy for Feed, in one place (each string lives here once; the owner hand-edits it).

const EXTRA_CODES = ["unreadable", "robots_unreachable", "over_limit"] as const;
export const SCAN_ERROR_CODES: readonly ScanErrorCode[] = [...FETCH_FAILURES, ...UNSUPPORTED_CODES, ...EXTRA_CODES];

function reasonFor(code: ScanErrorCode): string {
  switch (code) {
    case "not_found":
      return "not found";
    case "timeout":
      return "timed out";
    case "rate_limited":
      return "the site asked Jobsmith to slow down";
    case "blocked_address":
    case "blocked_port":
    case "blocked_scheme":
      return "blocked address";
    default:
      return "unreadable answer";
  }
}

// Why a source is failing, in words (spec 6).
export const HEALTH_REASONS = Object.fromEntries(SCAN_ERROR_CODES.map((code) => [code, reasonFor(code)])) as Record<
  ScanErrorCode,
  string
>;

export const UNSUPPORTED_MESSAGES: Record<UnsupportedCode, string> = {
  robots_disallowed: "The site's robots.txt does not allow Jobsmith to read this page.",
  script_rendered: "This page builds its job list in the browser, which Jobsmith cannot read.",
  no_job_links: "Jobsmith found no job links on this page.",
  login_required: "This link needs a sign-in.",
  no_link: "Add a link to this company's jobs.",
};

function clock(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
}

// "Last check failed. Trying again at 14:00."
export function warningLine(nextAt: Date, timeZone: string): string {
  return `Last check failed. Trying again at ${clock(nextAt, timeZone)}.`;
}

// "Found 42 open roles. 3 match your filters."
export function trackResultLine(listed: number, matching: number): string {
  const found = `Found ${listed} open ${listed === 1 ? "role" : "roles"}.`;
  return `${found} ${matching} ${matching === 1 ? "matches" : "match"} your filters.`;
}

const VENDOR_LABELS: Record<string, string> = { greenhouse: "Greenhouse", ashby: "Ashby", lever: "Lever" };

// "Greenhouse board", "Careers page", or "Careers page, Greenhouse board found" when the
// careers page wraps one of the three boards.
export function readerLabel(input: { atsKind: string | null; embedFound: boolean }): string {
  const vendor = input.atsKind ? VENDOR_LABELS[input.atsKind] : undefined;
  if (!vendor) return "Careers page";
  return input.embedFound ? `Careers page, ${vendor} board found` : `${vendor} board`;
}

// ---------- the Feed page (Milestone 17) ----------

export const FEED_COPY = {
  heading: "Feed",
  empty: "Track a company to see its new roles here.",
  emptyLink: "Companies",
  nothingHere: "Nothing here.",
  addToBoard: "Add to board",
  dismiss: "Dismiss",
  restore: "Restore",
  undo: "Undo",
  openIt: "Open it",
  added: "Added to your board.",
  alreadyOnBoard: "This job is already on your board.",
  dismissed: "Dismissed.",
  restored: "Restored.",
  somethingWrong: "Something went wrong. Nothing was changed.",
  showMore: "Show more",
  onYourBoard: "On your board",
  hadBefore: "You had this job before",
  scoreThisJob: "Score this job",
  scoringResumes: "Scoring resumes tomorrow.",
  scoring: "Scoring.",
  scoreFailed: "Could not score this job.",
  aiOff: "Scoring is off because no AI provider is set up.",
  noResume: "Add your resume to Profile to score roles.",
  noBody: "This role has no posting text to score yet.",
  openOriginal: "Open original",
  snoozeSource: "Snooze source",
  markGroupSeen: "Mark group seen",
  stopTracking: "Stop tracking",
} as const;

export const VIEW_LABELS = { review: "To review", saved: "Saved", dismissed: "Dismissed", expired: "Expired" } as const;
export const GROUP_LABELS = { company: "By company", source: "By source" } as const;
export const MIN_LABELS = { any: "Any score", "40": "40 and up", threshold: "At my threshold" } as const;
export const MODE_LABELS = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" } as const;
export const FILTER_NAMES: Record<string, string> = { title: "title", location: "location", work_mode: "work mode", pay: "pay" };

export function alsoOnLine(n: number): string {
  return `Also on ${n} ${n === 1 ? "source" : "sources"}`;
}
export function missesLine(failed: readonly string[]): string {
  return `Misses: ${failed.map((f) => FILTER_NAMES[f] ?? f).join(", ")}`;
}
export function snoozeDaysLabel(days: number): string {
  return days === 1 ? "1 day" : `${days} days`;
}
export function groupAnnouncement(label: string, n: number): string {
  return `${label}, ${n} ${n === 1 ? "role" : "roles"}.`;
}
export function markedSeenLine(n: number): string {
  return n === 0 ? "Nothing new to mark." : `Marked ${n} ${n === 1 ? "role" : "roles"} seen.`;
}
