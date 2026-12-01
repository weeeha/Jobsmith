// Runs a Feed scan pass from the command line: pnpm feed:scan [--budget-seconds N] [--user <email>] [--source <id>]
// Also the line a cron entry runs on a self-hosted copy. Prints one line per source and exits 0 when the pass ran.
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { scoped } from "@/lib/db/scoped";
import { feedDeps } from "@/lib/feed/deps";
import { formatReportLine, parseFeedScanArgs } from "@/lib/feed/cli";
import { FULL_LIMITS, runDueScans } from "@/lib/feed/schedule";
import { scanSource } from "@/lib/feed/scan";
import { TIMING } from "@/lib/feed/values";

async function main(): Promise<void> {
  let args;
  try {
    args = parseFeedScanArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Bad arguments.");
    process.exitCode = 1;
    return;
  }
  const db = getDb();
  const now = new Date();
  const deps = feedDeps();

  if (args.sourceId) {
    const [row] = await db.select({ userId: schema.feedSource.userId }).from(schema.feedSource).where(eq(schema.feedSource.id, args.sourceId));
    if (!row) {
      console.error("No such source.");
      process.exitCode = 1;
      return;
    }
    const result = await scanSource(
      scoped(db, row.userId),
      args.sourceId,
      { trigger: "command", now, budgetMs: Math.min(args.budgetMs, TIMING.sourceCeilingMs), maxDetailCalls: FULL_LIMITS.detailCallsPerSource },
      deps,
    );
    if (result.ok) console.info(formatReportLine(result.data));
    return;
  }

  let userId: string | undefined;
  if (args.userEmail) {
    const [row] = await db.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.email, args.userEmail));
    if (!row) {
      console.error("No account has that address.");
      process.exitCode = 1;
      return;
    }
    userId = row.id;
  }

  const report = await runDueScans(db, { now, budgetMs: args.budgetMs, trigger: "command", userId, limits: FULL_LIMITS }, deps);
  if (report.status === "off") console.info("FEED_SCAN is off. Nothing was scanned.");
  for (const line of report.reports) console.info(formatReportLine(line));
  console.info(`[feed] done started=${report.started} skipped=${report.skipped} left_due=${report.leftDue}`);
}

main().then(
  () => process.exit(process.exitCode ?? 0),
  (error: unknown) => {
    console.error("[feed] failed", error instanceof Error ? error.constructor.name : "UnknownError");
    process.exit(1);
  },
);
