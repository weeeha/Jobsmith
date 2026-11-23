import type { Db } from "@/lib/db/client";
import { getDb } from "@/lib/db/client";
import { feedDeps } from "@/lib/feed/deps";
import { logFeedError } from "@/lib/feed/log";
import { FULL_LIMITS, runDueScans, type PassReport, type ScheduleDeps } from "@/lib/feed/schedule";
import { TIMING } from "@/lib/feed/values";

// The tick route is Hosted's and runs for 60 seconds (decision D28). The feed step gets what the
// tick has left less 10 seconds, at most 120: about 50 seconds when it is called at the start.
export const TICK_ROUTE_MS = 60_000;

const NOTHING: PassReport = { status: "ran", started: 0, skipped: 0, leftDue: 0, scoresReserved: 0, scoresRefused: 0, reports: [] };

// One cron pass. Never throws.
export async function runFeedStep(
  input: { now: Date; budgetMs: number },
  db: Db = getDb(),
  deps: ScheduleDeps = feedDeps(),
): Promise<PassReport> {
  const budgetMs = Math.min(input.budgetMs - TIMING.cronBudgetReserveMs, TIMING.cronBudgetMaxMs);
  if (budgetMs <= 0) return NOTHING;
  try {
    return await runDueScans(db, { now: input.now, budgetMs, trigger: "cron", limits: FULL_LIMITS }, deps);
  } catch (error) {
    logFeedError(null, error);
    return NOTHING;
  }
}

// The step in Hosted's shape (db, deps, now, limit): the number of sources scanned.
export async function feedTickStep(db: Db, _deps: unknown, now: Date, _limit?: number): Promise<number> {
  const left = TICK_ROUTE_MS - (Date.now() - now.getTime());
  const report = await runFeedStep({ now, budgetMs: left }, db);
  return report.started;
}
