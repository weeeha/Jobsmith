import { getDb } from "@/lib/db/client";
import type { Scoped } from "@/lib/db/scoped";
import { feedDeps } from "./deps";
import { logFeedError } from "./log";
import { HOME_LIMITS, runDueScans } from "./schedule";
import { TIMING } from "./values";

// Home scans for the user only when no scheduler has: one of their sources is over 90 minutes
// overdue and they had no `home` run in the last 15 minutes (spec 5.10).
export async function shouldScanOnHome(s: Scoped, now: Date): Promise<boolean> {
  if (!(await s.feedSource.overdueFor(now, TIMING.homeOverdueMs / 60_000))) return false;
  const last = await s.scanRun.latestStartedAtForUser(["home"]);
  return last === null || now.getTime() - last.getTime() >= TIMING.homeRunSpacingMs;
}

// Run through after(), never awaited by the page, so the attention list renders first. It never
// throws and never scores (HOME_LIMITS).
export async function scanOnHome(userId: string, now: Date): Promise<void> {
  try {
    await runDueScans(
      getDb(),
      { now, budgetMs: TIMING.homeBudgetMs, trigger: "home", userId, limits: HOME_LIMITS },
      feedDeps(),
    );
  } catch (error) {
    logFeedError(null, error);
  }
}
