import type { CompanyRow, FeedSourceRow } from "@/lib/db/scoped";
import { HEALTH_REASONS, UNSUPPORTED_MESSAGES, readerLabel, warningLine } from "./messages";
import type { FeedHealth, ScanErrorCode, UnsupportedCode } from "./values";

// What a tracked company's card shows (spec 5.1, 6).
export type TrackingView = {
  sourceId: string;
  reader: string;
  lastCheck: Date | null;
  openRoles: number;
  matchingRoles: number;
  health: FeedHealth;
  // One sentence for a warning, a failing or an unsupported source; null when all is well.
  healthLine: string | null;
  nextScanAt: Date | null;
  canCheckNow: boolean;
  openCareersUrl: string | null;
};

const clock = (at: Date, timeZone: string): string =>
  new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);

export function trackingView(input: {
  source: FeedSourceRow;
  company: CompanyRow;
  matchingRoles: number;
  canCheckNow: boolean;
  timeZone: string;
}): TrackingView {
  const { source, company, timeZone } = input;
  const code = source.errorCode as ScanErrorCode | null;
  let healthLine: string | null = null;
  if (source.health === "warning") {
    healthLine = warningLine(source.nextScanAt, timeZone);
  } else if (source.health === "failing") {
    const reason = code ? (HEALTH_REASONS[code] ?? "unreadable answer") : "unreadable answer";
    healthLine = `Checks keep failing: ${reason}. Trying again at ${clock(source.nextScanAt, timeZone)}.`;
  } else if (source.health === "unsupported") {
    healthLine = code && code in UNSUPPORTED_MESSAGES ? UNSUPPORTED_MESSAGES[code as UnsupportedCode] : UNSUPPORTED_MESSAGES.no_link;
  }
  const vendor = company.atsKind === "greenhouse" || company.atsKind === "ashby" || company.atsKind === "lever";
  return {
    sourceId: source.id,
    // A vendor kind next to a careers link means the careers page wraps that board (spec 5.2 step 3).
    reader: readerLabel({ atsKind: company.atsKind, embedFound: vendor && company.careersUrl !== null }),
    lastCheck: source.lastScanAt,
    openRoles: source.listedCount,
    matchingRoles: input.matchingRoles,
    health: source.health,
    healthLine,
    nextScanAt: source.health === "unsupported" ? null : source.nextScanAt,
    canCheckNow: input.canCheckNow,
    openCareersUrl: company.careersUrl,
  };
}
