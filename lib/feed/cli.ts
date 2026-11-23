import { formatScanLine } from "./log";
import type { ScanReport } from "./scan";
import { TIMING } from "./values";

export type FeedScanArgs = { budgetMs: number; userEmail: string | null; sourceId: string | null };

// pnpm feed:scan [--budget-seconds N] [--user <email>] [--source <id>]. The budget is 600 seconds
// unless given and at most 3,600; a value that is not a whole number of seconds is an error.
export function parseFeedScanArgs(argv: string[]): FeedScanArgs {
  const out: FeedScanArgs = { budgetMs: TIMING.commandBudgetDefaultMs, userEmail: null, sourceId: null };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (flag === "--budget-seconds" || flag === "--user" || flag === "--source") {
      if (value === undefined || value.startsWith("--")) throw new Error(`${flag} needs a value.`);
      i += 1;
      if (flag === "--budget-seconds") {
        if (!/^\d+$/.test(value) || Number(value) < 1) throw new Error("--budget-seconds needs a whole number of seconds.");
        out.budgetMs = Math.min(Number(value) * 1000, TIMING.commandBudgetMaxMs);
      } else if (flag === "--user") {
        out.userEmail = value;
      } else {
        out.sourceId = value;
      }
    } else {
      throw new Error(`Unknown argument ${flag}.`);
    }
  }
  return out;
}

// One line per source: outcome, counts and milliseconds, never a role title.
export function formatReportLine(report: ScanReport): string {
  return formatScanLine(report, "command");
}
