import type { Db } from "@/lib/db/client";
import type { Scoped } from "@/lib/db/scoped";
import { fitDeps } from "@/lib/fit/deps";
import { runRetention } from "./retention";
import { scoreEligibleItems } from "./score";
import { createInAppBatch } from "@/lib/notify/batch";
import { deliverAsFound, sendDigests } from "@/lib/notify/digest";
import { telegramPollStep } from "@/lib/notify/telegram/updates";
import { notifyDeps } from "@/lib/notify/deps";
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
  // When the pass budget runs out (epoch ms): scoring stops there.
  budgetEndsAt?: number;
};
export type UserStep = (s: Scoped, ctx: UserStepContext) => Promise<Partial<Pick<PassReport, "scoresReserved" | "scoresRefused">> | void>;
export type PassStep = (db: Db, input: RunDueScansInput, deps: ScheduleDeps) => Promise<void>;
export type PassSteps = { preSteps: PassStep[]; userSteps: UserStep[]; postSteps: PassStep[] };

const retentionStep: UserStep = async (s, ctx) => {
  await runRetention(s, ctx.now);
};

// Scoring runs at the end of a cron or command pass only (spec 5.5): the Home fallback never scores.
const SCORING_LIMIT = 60;
export const scoringStep: UserStep = async (s, ctx) => {
  if (!ctx.limits.score || (ctx.trigger !== "cron" && ctx.trigger !== "command")) return;
  const fit = ctx.deps.fit ?? fitDeps();
  const result = await scoreEligibleItems(s, fit, {
    now: ctx.now,
    limit: SCORING_LIMIT,
    db: s.db,
    shouldStop: ctx.budgetEndsAt === undefined ? undefined : () => ctx.deps.now().getTime() >= ctx.budgetEndsAt!,
  });
  return { scoresReserved: result.reserved, scoresRefused: result.refused };
};

// After scoring and retention (spec 5.10 step 3): one in-app batch for the items this pass found.
// Not for the Home fallback, which only keeps the list fresh.
export const notifyStep: UserStep = async (s, ctx) => {
  if (ctx.trigger === "home") return;
  const deps = ctx.deps.notify ?? notifyDeps();
  await createInAppBatch(s, ctx.now, deps);
  await deliverAsFound(s, ctx.now, deps);
};

// After every user's work: the digests that have come due, one message per channel.
export const digestStep: PassStep = async (db, input, deps) => {
  await sendDigests(db, input.now, deps.notify ?? notifyDeps());
};

export function defaultSteps(): PassSteps {
  return { preSteps: [telegramPollStep], userSteps: [retentionStep, scoringStep, notifyStep], postSteps: [digestStep] };
}
