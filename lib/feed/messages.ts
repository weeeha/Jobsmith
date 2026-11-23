import { FETCH_FAILURES } from "@/lib/intake/fetch-guard";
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
