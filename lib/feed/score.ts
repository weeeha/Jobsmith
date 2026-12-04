import { scoreFit } from "@/lib/ai/score-fit";
import type { Db } from "@/lib/db/client";
import type { Scoped } from "@/lib/db/scoped";
import type { FeedItemRow } from "@/lib/db/scoped/feed-item";
import { refundFor, reserveFor } from "@/lib/credits/metered";
import type { Reservation } from "@/lib/credits/meter";
import { env } from "@/lib/env";
import type { FitDeps } from "@/lib/fit/deps";
import { loadFitProfile } from "@/lib/fit/profile";
import { fitReadiness } from "@/lib/fit/readiness";
import { toStoredFit } from "@/lib/fit/stored";
import { getActivePack } from "@/lib/packs/active";
import { packRef } from "@/lib/packs/schema";
import { isTimeZone, zonedDate } from "@/lib/time/zone";
import { logFeedError } from "./log";
import { effectiveScoreCap, parseFeedSettings } from "./settings";
import { SCORE_DEFAULTS } from "./values";

export type ScoreReason =
  | "feed_cap"
  | "no_credits"
  | "cap_task_day"
  | "cap_day"
  | "cap_global"
  | "suspended"
  | "ai_off"
  | "no_resume"
  | "no_body"
  | "misses_filters"
  | "not_primary"
  | "wrong_state";
export type ScoreItemResult = { status: "done" | "failed" | "capped" | "not_eligible"; reason: ScoreReason | null };

const DEFAULT_ZONE = "UTC";
const DAY_MS = 86_400_000;

// A refusal rolls the transaction back through this sentinel (the feed count and the Meter move together).
class Refused extends Error {
  constructor(readonly reason: ScoreReason) {
    super(reason);
  }
}

/** The daily reservation: one statement, false means no row came back and no call may be made. */
export function reserveScore(tx: Scoped, input: { now: Date; cap: number; timeZone: string }): Promise<boolean> {
  return tx.profile.reserveFeedScore({ day: zonedDate(input.now, input.timeZone), cap: input.cap });
}

// The only two functions that touch Hosted's Meter (spec 5.5). A missing meter reserves nothing.
async function meterScore(
  tx: Scoped,
  deps: FitDeps,
  now: Date,
): Promise<{ reservation: Reservation | null } | { refused: ScoreReason }> {
  const outcome = await reserveFor({ meter: deps.meter, db: tx.db }, { userId: tx.userId, task: "score_fit", now });
  return outcome.kind === "ok" ? { reservation: outcome.reservation } : { refused: outcome.code };
}

async function refundScore(db: Db, deps: FitDeps, userId: string, reservation: Reservation | null, now: Date) {
  await refundFor({ meter: deps.meter, db }, reservation, { userId, now });
}

function failedAttempts(fit: unknown): number {
  const n = (fit as { failedAttempts?: unknown } | null)?.failedAttempts;
  return typeof n === "number" ? n : 0;
}

// The local day a cap last refused an item, kept in the fit document beside failedAttempts.
// Not updatedAt: every scan stamps that on the items it lists.
function cappedOn(fit: unknown): string | null {
  const day = (fit as { cappedOn?: unknown } | null)?.cappedOn;
  return typeof day === "string" ? day : null;
}

function cappedFit(fit: unknown, day: string): Record<string, unknown> {
  const kept = typeof fit === "object" && fit !== null && !Array.isArray(fit) ? fit : {};
  return { ...kept, cappedOn: day };
}

function ceiling(): number {
  try {
    return env().FEED.scoresPerDayMax;
  } catch {
    return SCORE_DEFAULTS.instanceCeiling;
  }
}

async function zoneOf(s: Scoped): Promise<string> {
  const row = await s.profile.get();
  return row?.timezone && isTimeZone(row.timezone) ? row.timezone : DEFAULT_ZONE;
}

function checkEligible(item: FeedItemRow, ready: ReturnType<typeof fitReadiness>, force: boolean): ScoreReason | null {
  if (item.state !== "new" && item.state !== "seen") return "wrong_state";
  if (item.duplicateOfId !== null) return "not_primary";
  if (ready === "ai_off") return "ai_off";
  if (ready === "no_posting") return "no_body";
  if (ready === "no_resume") return "no_resume";
  if (!item.filterPass && !force) return "misses_filters";
  return null;
}

// Why an item cannot be scored now, or null when it can (spec 5.5). `force` is the user's tap on
// "Score this job", which lets an item that misses the filters through.
export async function itemScoreBlock(s: Scoped, item: FeedItemRow, ai: FitDeps["ai"], force: boolean): Promise<ScoreReason | null> {
  const profile = await loadFitProfile(s);
  return checkEligible(item, fitReadiness({ aiOn: ai !== null, postingMd: item.postingMd, resumeMd: profile.resumeMd }), force);
}

/**
 * Scores one feed item under the daily cap and the credit meter. The feed count and the
 * Meter reservation are taken in one transaction before the call: a refusal from either, or
 * a crash, rolls back both. A call that fails is refunded by the Meter and keeps its feed count.
 */
export async function scoreItem(
  s: Scoped,
  itemId: string,
  deps: FitDeps,
  ctx: { now: Date; force: boolean; db: Db },
): Promise<ScoreItemResult> {
  const item = await s.feedItem.getById(itemId);
  if (!item) return { status: "not_eligible", reason: "wrong_state" };
  const profile = await loadFitProfile(s);
  const ready = fitReadiness({ aiOn: deps.ai !== null, postingMd: item.postingMd, resumeMd: profile.resumeMd });
  const blocked = checkEligible(item, ready, ctx.force);
  if (blocked) return { status: "not_eligible", reason: blocked };

  const row = await s.profile.get();
  const cap = effectiveScoreCap(parseFeedSettings(row?.feed), ceiling());
  const timeZone = await zoneOf(s);
  let reservation: Reservation | null = null;
  try {
    await s.transaction(async (tx) => {
      if (!(await reserveScore(tx, { now: ctx.now, cap, timeZone }))) throw new Refused("feed_cap");
      const metered = await meterScore(tx, deps, ctx.now);
      if ("refused" in metered) throw new Refused(metered.refused);
      reservation = metered.reservation;
    });
  } catch (error) {
    if (error instanceof Refused) {
      await s.feedItem.update(itemId, { fitStatus: "capped", fit: cappedFit(item.fit, zonedDate(ctx.now, timeZone)) }, ctx.now);
      return { status: "capped", reason: error.reason };
    }
    throw error;
  }

  await s.feedItem.update(itemId, { fitStatus: "pending" }, ctx.now);
  const active = await getActivePack(s);
  let outcome: Awaited<ReturnType<typeof scoreFit>>;
  try {
    outcome = await scoreFit(
      deps.ai,
      {
        posting: {
          roleTitle: item.roleTitle,
          companyName: item.companyName,
          location: item.location,
          workMode: item.workMode,
          compMin: item.compMin,
          compMax: item.compMax,
          compCurrency: item.compCurrency,
          bodyMd: item.postingMd ?? "",
        },
        headline: profile.headline,
        resumeMd: profile.resumeMd ?? "",
        preferences: profile.preferences,
      },
      { userId: s.userId, addendum: active.pack.prompts.scoreFit },
    );
  } catch (error) {
    await refundScore(ctx.db, deps, s.userId, reservation, ctx.now);
    await s.feedItem.update(itemId, { fitStatus: "failed", fit: { failedAttempts: failedAttempts(item.fit) + 1 } }, ctx.now);
    logFeedError(item.sourceId, error);
    return { status: "failed", reason: null };
  }

  if (outcome.status === "scored" && outcome.fit !== null) {
    await s.feedItem.update(itemId, {
      fitStatus: "done",
      fitScore: outcome.fit.score,
      fit: toStoredFit(outcome.fit, outcome.modelId ?? "unknown", ctx.now, packRef(active.pack)),
    }, ctx.now);
    return { status: "done", reason: null };
  }
  await refundScore(ctx.db, deps, s.userId, reservation, ctx.now);
  await s.feedItem.update(itemId, { fitStatus: "failed", fit: { failedAttempts: failedAttempts(item.fit) + 1 } }, ctx.now);
  return { status: "failed", reason: null };
}

const REFUSAL_STOPS: readonly ScoreReason[] = ["feed_cap", "no_credits", "cap_task_day", "cap_day", "cap_global", "suspended"];

/**
 * The end of a cron or command pass: scores eligible items, tracked companies first, then
 * newest, until the cap, the credits or the budget stop it. The items left unscored when a
 * cap or the Meter refuses are marked `capped` and offered again the next local day.
 */
export async function scoreEligibleItems(
  s: Scoped,
  deps: FitDeps,
  ctx: { now: Date; limit: number; db: Db; shouldStop?: () => boolean },
): Promise<{ reserved: number; refused: number; done: number; failed: number }> {
  const totals = { reserved: 0, refused: 0, done: 0, failed: 0 };
  const timeZone = await zoneOf(s);
  const today = zonedDate(ctx.now, timeZone);
  const candidates = (await s.feedItem.listScoringCandidates())
    .filter((c) => {
      if (c.fitStatus === "failed") return failedAttempts(c.fit) === 1;
      if (c.fitStatus === "capped") {
        const young = ctx.now.getTime() - c.firstSeenAt.getTime() < SCORE_DEFAULTS.capRetryDays * DAY_MS;
        // No recorded day: capped before the day was kept, so it is due.
        const day = cappedOn(c.fit);
        return young && (day === null || day < today);
      }
      return true;
    })
    .slice(0, ctx.limit);

  let stopped = false;
  for (const candidate of candidates) {
    if (stopped) {
      await s.feedItem.update(candidate.id, { fitStatus: "capped", fit: cappedFit(candidate.fit, today) }, ctx.now);
      continue;
    }
    if (ctx.shouldStop?.()) break;
    const result = await scoreItem(s, candidate.id, deps, { now: ctx.now, force: false, db: ctx.db });
    if (result.status === "capped") {
      totals.refused += 1;
      if (result.reason !== null && REFUSAL_STOPS.includes(result.reason)) stopped = true;
    } else if (result.status === "done") {
      totals.reserved += 1;
      totals.done += 1;
    } else if (result.status === "failed") {
      totals.reserved += 1;
      totals.failed += 1;
    }
  }
  return totals;
}
