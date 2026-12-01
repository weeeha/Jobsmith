import type { Db } from "@/lib/db/client";
import { logJobs } from "./log";
import { feedTickStep } from "./feed";
import {
  clearExpiredResumeDrafts,
  compareLedgers,
  deleteUnverifiedAccounts,
  endExpiredTrials,
  endLapsedPlans,
  purgeBillingEvents,
  purgeVerifiedDeletions,
  retryFailedDeletions,
  runPendingDeletions,
  sendGlobalCapAlert,
  sendTrialEnding,
  settleStalledGenerations,
  type TickDeps,
} from "./steps";

export type { TickDeps } from "./steps";

type Step = (db: Db, deps: TickDeps, now: Date, limit?: number) => Promise<number>;

// Later milestones add their steps to this list. Each is bounded to 50 items,
// so one run stays well under the route's 60 seconds.
export const STEPS: { name: string; run: Step }[] = [
  { name: "deleteUnverifiedAccounts", run: deleteUnverifiedAccounts },
  { name: "runPendingDeletions", run: runPendingDeletions },
  { name: "retryFailedDeletions", run: retryFailedDeletions },
  { name: "purgeVerifiedDeletions", run: purgeVerifiedDeletions },
  { name: "clearExpiredResumeDrafts", run: clearExpiredResumeDrafts },
  { name: "settleStalledGenerations", run: settleStalledGenerations },
  { name: "compareLedgers", run: compareLedgers },
  { name: "sendGlobalCapAlert", run: sendGlobalCapAlert },
  { name: "endExpiredTrials", run: endExpiredTrials },
  { name: "endLapsedPlans", run: endLapsedPlans },
  { name: "sendTrialEnding", run: sendTrialEnding },
  { name: "purgeBillingEvents", run: purgeBillingEvents },
  // Feed registers its scan last, after the Hosted steps, with what the tick has left (decision D28).
  { name: "feedTickStep", run: feedTickStep },
];

// One failing step does not stop the others: it logs and counts as 0.
export async function runTick(db: Db, deps: TickDeps, now: Date): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const step of STEPS) {
    const started = Date.now();
    try {
      counts[step.name] = await step.run(db, deps, now);
      logJobs({ step: step.name, handled: counts[step.name], ms: Date.now() - started });
    } catch (error) {
      counts[step.name] = 0;
      logJobs({ step: step.name, handled: 0, ms: Date.now() - started, error: error instanceof Error ? error.name : "error" });
    }
  }
  return counts;
}
