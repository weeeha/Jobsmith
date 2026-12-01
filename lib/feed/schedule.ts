import type { Db } from "@/lib/db/client";
import { dueSources } from "@/lib/db/system";
import { scoped } from "@/lib/db/scoped";
import { env } from "@/lib/env";
import type { FitDeps } from "@/lib/fit/deps";
import type { NotifyDeps } from "@/lib/notify/write";
import { createHostLimiter } from "./limiter";
import { logFeedError, logPass } from "./log";
import { scanSource, type ScanDeps, type ScanReport } from "./scan";
import { defaultSteps, type PassSteps } from "./steps";
import { FEED_LIMITS, TIMING, type ScanTrigger } from "./values";

// Callers differ in what one pass may do (spec 5.10); the numbers live here, once.
export type PassLimits = {
  sourcesPerUser: number;
  detailCallsPerSource: number;
  requestsPerUser: number;
  sourcesTotal: number;
  score: boolean;
};
export const FULL_LIMITS: PassLimits = {
  sourcesPerUser: 20,
  detailCallsPerSource: FEED_LIMITS.detailCallsPerSource,
  requestsPerUser: FEED_LIMITS.requestsPerUserPerPass,
  sourcesTotal: 200,
  score: true,
};
export const HOME_LIMITS: PassLimits = {
  sourcesPerUser: 5,
  detailCallsPerSource: 3,
  requestsPerUser: FEED_LIMITS.requestsPerUserPerPass,
  sourcesTotal: 5,
  score: false,
};

export type RunDueScansInput = { now: Date; budgetMs: number; trigger: ScanTrigger; userId?: string; limits: PassLimits };
export type PassReport = {
  status: "off" | "ran";
  started: number;
  skipped: number;
  leftDue: number;
  scoresReserved: number;
  scoresRefused: number;
  reports: ScanReport[];
};
export type ScheduleDeps = ScanDeps & {
  sleep?: (ms: number) => Promise<void>;
  steps?: PassSteps;
  // Overrides FEED_SCAN (tests); the default reads the environment.
  scanOff?: boolean;
  // What scoring needs (the model driver, the Meter); the default is fitDeps().
  fit?: FitDeps;
  // Alert channels and config; the default is notifyDeps().
  notify?: NotifyDeps;
};

const emptyReport = (status: PassReport["status"]): PassReport => ({
  status,
  started: 0,
  skipped: 0,
  leftDue: 0,
  scoresReserved: 0,
  scoresRefused: 0,
  reports: [],
});

function scanIsOff(deps: ScheduleDeps): boolean {
  if (deps.scanOff !== undefined) return deps.scanOff;
  try {
    return env().FEED.scanOff;
  } catch {
    // No usable environment (a script run without one): scanning stays on.
    return false;
  }
}

// The one entry point of every scan (spec 5.10). It never throws: a failing source or step is
// logged and the pass goes on. A lease on each source row makes overlapping clocks safe.
export async function runDueScans(db: Db, input: RunDueScansInput, deps: ScheduleDeps): Promise<PassReport> {
  if (scanIsOff(deps)) return emptyReport("off");
  const report = emptyReport("ran");
  const startedAt = deps.now().getTime();
  const remaining = () => input.budgetMs - (deps.now().getTime() - startedAt);
  // No new source starts with too little budget left: 30 seconds, or half of a smaller budget (Home's 20).
  const minToStart = Math.min(TIMING.minBudgetToStartMs, Math.floor(input.budgetMs / 2));
  const steps = deps.steps ?? defaultSteps();

  for (const step of steps.preSteps) {
    try {
      await step(db, input, deps);
    } catch (error) {
      logFeedError(null, error);
    }
  }

  let pairs: { userId: string; sourceId: string }[] = [];
  try {
    pairs = await dueSources(db, input.now, input.limits.sourcesTotal, {
      userId: input.userId,
      perUser: input.limits.sourcesPerUser,
    });
  } catch (error) {
    logFeedError(null, error);
  }

  const limiter = createHostLimiter({
    clock: { now: () => deps.now().getTime(), sleep: deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))) },
  });
  const fetch = limiter.wrap(deps.fetch);
  const requestsByUser = new Map<string, number>();
  const touched = new Map<string, string[]>();

  let cursor = 0;
  const worker = async () => {
    for (;;) {
      const pair = pairs[cursor];
      if (!pair) return;
      cursor += 1;
      if (remaining() < minToStart || (requestsByUser.get(pair.userId) ?? 0) >= input.limits.requestsPerUser) {
        report.leftDue += 1;
        continue;
      }
      const s = scoped(db, pair.userId);
      let leased = false;
      try {
        leased = await s.feedSource.takeLease(pair.sourceId, input.now, new Date(input.now.getTime() + TIMING.leaseMs));
        if (!leased) {
          report.skipped += 1;
          continue;
        }
        report.started += 1;
        const ids = touched.get(pair.userId) ?? [];
        ids.push(pair.sourceId);
        touched.set(pair.userId, ids);
        const result = await scanSource(
          s,
          pair.sourceId,
          {
            trigger: input.trigger,
            now: input.now,
            budgetMs: Math.min(TIMING.sourceCeilingMs, Math.max(1, remaining())),
            maxDetailCalls: input.limits.detailCallsPerSource,
          },
          { fetch, now: deps.now, rand: deps.rand },
        );
        if (result.ok) {
          report.reports.push(result.data);
          requestsByUser.set(pair.userId, (requestsByUser.get(pair.userId) ?? 0) + result.data.requests);
        }
      } catch (error) {
        logFeedError(pair.sourceId, error);
      } finally {
        if (leased) {
          try {
            await s.feedSource.clearLease(pair.sourceId);
          } catch (error) {
            logFeedError(pair.sourceId, error);
          }
        }
      }
    }
  };
  await Promise.all(Array.from({ length: TIMING.inFlightMax }, () => worker()));

  for (const [userId, touchedSourceIds] of touched) {
    const s = scoped(db, userId);
    for (const step of steps.userSteps) {
      try {
        const result = await step(s, { now: input.now, limits: input.limits, trigger: input.trigger, deps, touchedSourceIds, budgetEndsAt: startedAt + input.budgetMs });
        if (result) {
          report.scoresReserved += result.scoresReserved ?? 0;
          report.scoresRefused += result.scoresRefused ?? 0;
        }
      } catch (error) {
        logFeedError(null, error);
      }
    }
  }

  for (const step of steps.postSteps) {
    try {
      await step(db, input, deps);
    } catch (error) {
      logFeedError(null, error);
    }
  }

  logPass({
    trigger: input.trigger,
    started: report.started,
    skipped: report.skipped,
    leftDue: report.leftDue,
    scoresReserved: report.scoresReserved,
    scoresRefused: report.scoresRefused,
    ms: Math.max(0, deps.now().getTime() - startedAt),
  });
  return report;
}
