import type { Db } from "@/lib/db/client";
import type { Scoped } from "@/lib/db/scoped";
import { runRetention } from "./retention";
import type { PassLimits, PassReport, RunDueScansInput, ScheduleDeps } from "./schedule";
import type { ScanTrigger } from "./values";

// The three lists a pass runs (decision D2). Later milestones edit these lists and never schedule.ts:
// scoring joins userSteps in Milestone 17, notifications and digests in Milestone 18.
export type UserStepContext = {
  now: Date;
  limits: PassLimits;
  trigger: ScanTrigger;
  deps: ScheduleDeps;
  touchedSourceIds: string[];
};
export type UserStep = (s: Scoped, ctx: UserStepContext) => Promise<Partial<Pick<PassReport, "scoresReserved" | "scoresRefused">> | void>;
export type PassStep = (db: Db, input: RunDueScansInput, deps: ScheduleDeps) => Promise<void>;
export type PassSteps = { preSteps: PassStep[]; userSteps: UserStep[]; postSteps: PassStep[] };

const retentionStep: UserStep = async (s, ctx) => {
  await runRetention(s, ctx.now);
};

export function defaultSteps(): PassSteps {
  return { preSteps: [], userSteps: [retentionStep], postSteps: [] };
}
