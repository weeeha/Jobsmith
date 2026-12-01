import { DrizzleQueryError } from "drizzle-orm";
import type { FeedSourceKind, ScanErrorCode, ScanOutcome, ScanTrigger } from "./values";

// Structural types, so this file imports nothing from scan.ts (no cycle).
export type ScanLogFields = {
  sourceId: string;
  kind: FeedSourceKind;
  host: string | null;
  outcome: ScanOutcome;
  errorCode: ScanErrorCode | null;
  requests: number;
  listed: number;
  newItems: number;
  changedItems: number;
  missingItems: number;
  expiredItems: number;
  filteredOut: number;
  details: number;
  ms: number;
};

export type PassLogFields = {
  trigger: ScanTrigger;
  started: number;
  skipped: number;
  leftDue: number;
  scoresReserved: number;
  scoresRefused: number;
  ms: number;
};

// A host name only: whatever follows a slash, a query or a fragment is dropped, so a path can never reach a log.
function hostOnly(host: string | null): string {
  if (!host) return "-";
  return host.split(/[/?#\s]/)[0]!.slice(0, 120) || "-";
}

// One line per source scan (spec 6, Logs): ids, names and counts, never a role title,
// a path or posting text.
export function formatScanLine(report: ScanLogFields, trigger: ScanTrigger): string {
  return [
    "[feed]",
    `source=${report.sourceId}`,
    `kind=${report.kind}`,
    `host=${hostOnly(report.host)}`,
    `trigger=${trigger}`,
    `outcome=${report.outcome}`,
    `error=${report.errorCode ?? "-"}`,
    `listed=${report.listed}`,
    `new=${report.newItems}`,
    `changed=${report.changedItems}`,
    `missing=${report.missingItems}`,
    `expired=${report.expiredItems}`,
    `filtered=${report.filteredOut}`,
    `details=${report.details}`,
    `requests=${report.requests}`,
    `ms=${report.ms}`,
  ].join(" ");
}

export function formatPassLine(report: PassLogFields): string {
  return [
    "[feed]",
    "pass",
    `trigger=${report.trigger}`,
    `started=${report.started}`,
    `skipped=${report.skipped}`,
    `left_due=${report.leftDue}`,
    `scores_reserved=${report.scoresReserved}`,
    `scores_refused=${report.scoresRefused}`,
    `ms=${report.ms}`,
  ].join(" ");
}

export function logScan(report: ScanLogFields, trigger: ScanTrigger): void {
  console.info(formatScanLine(report, trigger));
}

export function logPass(report: PassLogFields): void {
  console.info(formatPassLine(report));
}

// The constructor name, plus a Postgres code and constraint for a Drizzle error, and nothing
// else: a Drizzle message is the whole SQL text with every bound parameter.
export function logFeedError(sourceId: string | null, error: unknown): void {
  const name = error instanceof Error ? error.constructor.name : "UnknownError";
  const where = sourceId ?? "-";
  if (error instanceof DrizzleQueryError) {
    const cause = error.cause as { code?: string; constraint?: string } | undefined;
    console.error("[feed]", where, name, { code: cause?.code, constraint: cause?.constraint });
    return;
  }
  console.error("[feed]", where, name);
}
