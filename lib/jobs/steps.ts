import { and, eq, inArray, isNotNull, isNull, lt, or } from "drizzle-orm";
import { takeToken } from "@/lib/auth/rate-key";
import { BILLING_EVENT_RETENTION_DAYS } from "@/lib/billing/driver";
import { mailDate } from "@/lib/billing/emails";
import { endLapsedIfDue, endTrialIfDue } from "@/lib/billing/state";
import { appLink } from "@/lib/email/links";
import { DELETION_MAX_ATTEMPTS } from "@/lib/account/ports";
import { features } from "@/lib/hosted/features";
import { requestDeletion, runDeletion } from "@/lib/account/delete";
import type { DeletionDeps } from "@/lib/account/ports";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { DRAFT_TTL_MS } from "@/lib/onboarding/draft";
import { scoped } from "@/lib/db/scoped";
import { settleStalled } from "@/lib/generate/run";
import { STALE_RUN_MS } from "@/lib/generate/values";
import { freeMeter, type Meter } from "@/lib/credits/meter";
import { claimCapAlert, globalUsage } from "@/lib/credits/global-day";
import { GLOBAL_ALERT_FRACTION } from "@/lib/credits/costs";
import { utcDay } from "@/lib/credits/period";
import type { EmailDriver } from "@/lib/email/driver";
import { addressOf, listDueLapses, listDueTrials, listRecentlyChangedAccounts, listStalledRunning, listTrialsEndingBetween } from "./cross-user";

export type TickDeps = {
  deletion: DeletionDeps;
  // The credit steps' own needs; without it they run on the free meter and send no mail.
  credits?: { meter: Meter; email: EmailDriver | null; adminEmails: string[]; globalCap: number };
};

export const UNVERIFIED_DAYS = 7;
export const RETRY_GAP_MS = 60 * 60 * 1000;
export const VERIFIED_JOB_DAYS = 30;
export const STEP_LIMIT = 50;

const DAY_MS = 86_400_000;

// Accounts that never verified their address are deleted after 7 days, through
// the same two steps as any deletion, so the address frees. No farewell mail:
// the address was never proven to belong to the person who typed it.
// Hosted copies only: a copy that is not hosted never verifies an address, so
// there every account is unverified, the owner's included.
export async function deleteUnverifiedAccounts(
  db: Db,
  deps: TickDeps,
  now: Date,
  limit = STEP_LIMIT,
): Promise<number> {
  if (!(deps.deletion.hosted ?? features().hosted)) return 0;
  const cutoff = new Date(now.getTime() - UNVERIFIED_DAYS * DAY_MS);
  const stale = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(and(eq(schema.user.emailVerified, false), lt(schema.user.createdAt, cutoff)))
    .limit(limit);
  const quiet: DeletionDeps = { ...deps.deletion, email: null };
  let handled = 0;
  for (const { id } of stale) {
    const requested = await requestDeletion(db, id, quiet);
    if (!requested.ok) continue;
    await runDeletion(db, requested.data.jobId, quiet);
    handled += 1;
  }
  return handled;
}

export async function runPendingDeletions(
  db: Db,
  deps: TickDeps,
  now: Date,
  limit = STEP_LIMIT,
): Promise<number> {
  void now;
  const jobs = await db
    .select({ id: schema.deletionJob.id })
    .from(schema.deletionJob)
    .where(eq(schema.deletionJob.status, "pending"))
    .orderBy(schema.deletionJob.requestedAt)
    .limit(limit);
  for (const { id } of jobs) await runDeletion(db, id, deps.deletion);
  return jobs.length;
}

// A failed job, or one stuck mid-run (the process died), is tried again up to 5
// times with an hour between attempts. After that it stays failed for admin.
export async function retryFailedDeletions(
  db: Db,
  deps: TickDeps,
  now: Date,
  limit = STEP_LIMIT,
): Promise<number> {
  const gap = new Date(now.getTime() - RETRY_GAP_MS);
  const jobs = await db
    .select({ id: schema.deletionJob.id })
    .from(schema.deletionJob)
    .where(
      and(
        inArray(schema.deletionJob.status, ["failed", "deleting", "verifying"]),
        lt(schema.deletionJob.attempts, DELETION_MAX_ATTEMPTS),
        or(isNull(schema.deletionJob.lastAttemptAt), lt(schema.deletionJob.lastAttemptAt, gap)),
      ),
    )
    .orderBy(schema.deletionJob.requestedAt)
    .limit(limit);
  for (const { id } of jobs) await runDeletion(db, id, deps.deletion);
  return jobs.length;
}

// A verified job holds no user id; it is kept 30 days for support, then goes.
export async function purgeVerifiedDeletions(
  db: Db,
  deps: TickDeps,
  now: Date,
  limit = STEP_LIMIT,
): Promise<number> {
  void deps;
  const cutoff = new Date(now.getTime() - VERIFIED_JOB_DAYS * DAY_MS);
  const old = await db
    .select({ id: schema.deletionJob.id })
    .from(schema.deletionJob)
    .where(and(eq(schema.deletionJob.status, "verified"), lt(schema.deletionJob.verifiedAt, cutoff)))
    .limit(limit);
  if (old.length === 0) return 0;
  await db.delete(schema.deletionJob).where(
    inArray(
      schema.deletionJob.id,
      old.map((row) => row.id),
    ),
  );
  return old.length;
}

// A resume draft sits in generation.output for a day. getDraft already refuses
// an older one; this clears the text itself for accounts that never come back.
export async function clearExpiredResumeDrafts(
  db: Db,
  deps: TickDeps,
  now: Date,
): Promise<number> {
  void deps;
  const rows = await db
    .update(schema.generation)
    .set({ output: null })
    .where(
      and(
        eq(schema.generation.task, "extract_resume"),
        isNotNull(schema.generation.output),
        lt(schema.generation.startedAt, new Date(now.getTime() - DRAFT_TTL_MS)),
      ),
    )
    .returning({ id: schema.generation.id });
  return rows.length;
}

// A run that sat in `running` past the stale limit (its function instance was
// lost) is failed as gen_stalled and refunded, through the same settle a page
// load uses. Across accounts, bounded to 50 runs.
export async function settleStalledGenerations(
  db: Db,
  deps: TickDeps,
  now: Date,
  limit = STEP_LIMIT,
): Promise<number> {
  const stalled = await listStalledRunning(db, new Date(now.getTime() - STALE_RUN_MS), limit);
  const users = [...new Set(stalled.map((row) => row.userId))];
  const meter = deps.credits?.meter ?? freeMeter;
  let settled = 0;
  for (const userId of users) {
    settled += await settleStalled(
      scoped(db, userId),
      { ai: null, meter, now: () => now, modelWrite: undefined, gate: async () => ({ ok: true }) },
      limit - settled,
    );
    if (settled >= limit) break;
  }
  return settled;
}

// The ledger is the record and the account is its sum. For the 50 accounts
// touched most recently, a difference is logged by id and both numbers (never
// text) and counted, so an edit by hand or a bug shows up within a tick.
export async function compareLedgers(db: Db, deps: TickDeps, now: Date, limit = STEP_LIMIT): Promise<number> {
  void deps;
  void now;
  let mismatches = 0;
  for (const account of await listRecentlyChangedAccounts(db, limit)) {
    const sums = await scoped(db, account.userId).creditLedger.sumDeltas();
    if (sums.allowance !== account.allowance || sums.bonus !== account.bonus) {
      mismatches += 1;
      console.error(
        "[credits]",
        JSON.stringify({
          event: "credits_mismatch",
          userId: account.userId,
          account: { allowance: account.allowance, bonus: account.bonus },
          ledger: sums,
        }),
      );
    }
  }
  return mismatches;
}

// One mail per admin per day, when the day's global spend reaches 80 percent of
// the cap. claimCapAlert is true only for the first caller of the day.
export async function sendGlobalCapAlert(db: Db, deps: TickDeps, now: Date): Promise<number> {
  const credits = deps.credits;
  if (!credits || !credits.email || credits.adminEmails.length === 0) return 0;
  const day = utcDay(now);
  const used = await globalUsage(db, day);
  if (used < credits.globalCap * GLOBAL_ALERT_FRACTION) return 0;
  if (!(await claimCapAlert(db, day))) return 0;
  let sent = 0;
  for (const to of credits.adminEmails) {
    const result = await credits.email.send({ to, template: "global_cap_alert", data: { used, cap: credits.globalCap } });
    if (result.ok) sent += 1;
  }
  return sent;
}

export const TRIAL_ENDING_DAYS = 3;

// A trial whose days are over becomes the Free plan, under the account's row lock
// so a reservation cannot interleave.
export async function endExpiredTrials(db: Db, deps: TickDeps, now: Date, limit = STEP_LIMIT): Promise<number> {
  void deps;
  let changed = 0;
  for (const userId of await listDueTrials(db, now, limit)) {
    const did = await db.transaction(async (tx) => {
      const s = scoped(tx, userId);
      await s.creditAccount.lockForUpdate();
      return endTrialIfDue(s, now);
    });
    if (did) changed += 1;
  }
  return changed;
}

// A paid plan whose grace is over, or that was canceled and whose period has
// ended, becomes Free. Bonus credits and data stay.
export async function endLapsedPlans(db: Db, deps: TickDeps, now: Date, limit = STEP_LIMIT): Promise<number> {
  void deps;
  let changed = 0;
  for (const userId of await listDueLapses(db, now, limit)) {
    const did = await db.transaction(async (tx) => {
      const s = scoped(tx, userId);
      await s.creditAccount.lockForUpdate();
      return endLapsedIfDue(s, now);
    });
    if (did) changed += 1;
  }
  return changed;
}

// One reminder per trial, when its end falls within the next 3 days. The token
// makes it once-only across ticks and lazy runs. Sends nothing with no email driver.
export async function sendTrialEnding(db: Db, deps: TickDeps, now: Date, limit = STEP_LIMIT): Promise<number> {
  const email = deps.credits?.email ?? deps.deletion.email;
  if (!email) return 0;
  const until = new Date(now.getTime() + TRIAL_ENDING_DAYS * DAY_MS);
  let sent = 0;
  for (const { userId, endsAt } of await listTrialsEndingBetween(db, now, until, limit)) {
    if (!(await takeToken(db, { key: `trial-ending:${userId}`, max: 1, windowMs: 14 * DAY_MS, now }))) continue;
    const to = await addressOf(db, userId);
    if (!to) continue;
    const result = await email.send({ to, template: "trial_ending", data: { endsOn: mailDate(endsAt), pricingUrl: appLink("/pricing") } });
    if (result.ok) sent += 1;
  }
  return sent;
}

// Event rows older than 90 days go; the provider keeps its own history.
export async function purgeBillingEvents(db: Db, deps: TickDeps, now: Date, limit = STEP_LIMIT): Promise<number> {
  void deps;
  const cutoff = new Date(now.getTime() - BILLING_EVENT_RETENTION_DAYS * DAY_MS);
  const old = await db
    .select({ id: schema.billingEvent.id })
    .from(schema.billingEvent)
    .where(lt(schema.billingEvent.processedAt, cutoff))
    .limit(limit);
  if (old.length === 0) return 0;
  await db.delete(schema.billingEvent).where(inArray(schema.billingEvent.id, old.map((r) => r.id)));
  return old.length;
}
