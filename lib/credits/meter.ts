import type { Db } from "@/lib/db/client";
import { fail, ok, type Result } from "@/lib/result";
import { scoped } from "@/lib/db/scoped";
import { effectivePlan, PLANS } from "@/lib/billing/plans";
import { env } from "@/lib/env";
import { features } from "@/lib/hosted/features";
import {
  costOf,
  DEFAULT_GLOBAL_DAILY_CAP,
  TASK_DAILY_CAPS,
  TTS_CREDITS_PER_1000_CHARS,
  type MeteredTask,
} from "./costs";
import { debitCredits, ensureFreeAccount, refundRows, rollPeriodIfDue, type RefundGroup } from "./ledger";
import { endLapsedIfDue, endTrialIfDue } from "@/lib/billing/state";
import { globalUsage, returnToGlobalDay, takeFromGlobalDay } from "./global-day";
import { utcDay, utcDayStart } from "./period";

export type MeterError = "suspended" | "cap_task_day" | "cap_day" | "cap_global" | "no_credits";
export type Reservation = { reservationId: string; credits: number };
export type ReserveInput = {
  userId: string;
  task: MeteredTask;
  units?: number;
  generationId?: string | null;
  now: Date;
};
export type RefundInput = {
  userId: string;
  ref: { reservationId: string } | { generationId: string };
  // Credits actually used by a partly finished run (a TTS batch); the rest returns.
  keepCredits?: number;
  now: Date;
};

// Every method takes the caller's database handle, so a reservation can run in
// the same transaction as the row it pays for.
export interface Meter {
  reserve(db: Db, input: ReserveInput): Promise<Result<Reservation, MeterError>>;
  refund(db: Db, input: RefundInput): Promise<Result<{ refunded: number }, "not_found">>;
}

// Allows everything and writes nothing: a self-hosted copy, and every copy
// until the credit tables exist.
export const freeMeter: Meter = {
  async reserve() {
    return ok({ reservationId: "free", credits: 0 });
  },
  async refund() {
    return ok({ refunded: 0 });
  },
};

export type DbMeterOptions = {
  // The global daily cap in credits; tests set it, the default reads the hosted config.
  globalCap?: () => number;
};

function configuredGlobalCap(): number {
  return env().HOSTED?.globalDailyCap ?? DEFAULT_GLOBAL_DAILY_CAP;
}

// Refund rows written after a roll sit in `bonus` although the debit was in
// `allowance`; for the "what is left to return" split only the total matters, so
// the group's refunded counters are set from the debit's own buckets, bonus first
// (the order refunds are written in).
function withRefundedByDebitBucket(
  g: RefundGroup,
  rows: { kind: string; reservationId: string | null; delta: number }[],
): RefundGroup {
  let refunded = rows
    .filter((r) => r.kind === "refund" && r.reservationId === g.reservationId)
    .reduce((n, r) => n + r.delta, 0);
  const bonus = Math.min(refunded, g.debited.bonus);
  refunded -= bonus;
  const allowance = Math.min(refunded, g.debited.allowance);
  return { ...g, refunded: { allowance, bonus } };
}

function logRefusal(code: MeterError, task: MeteredTask): void {
  console.info("[credits]", JSON.stringify({ event: "refused", code, task }));
}

/**
 * Reserves credits in one transaction that holds the account's row lock, so two
 * parallel calls against a balance that covers one cannot both pass the check.
 *
 * Refusals come in this order: suspended, cap_task_day, cap_day, cap_global,
 * no_credits. The global take is one atomic statement and runs after the balance
 * check, under the row lock, so a refusal never has a global take to undo and a
 * new Free account made for the first reservation (D18) is kept.
 */
export function dbMeter(options: DbMeterOptions = {}): Meter {
  const globalCap = options.globalCap ?? configuredGlobalCap;
  return {
    async reserve(db, input) {
      const cost = costOf(input.task, input.units);
      const reservationId = crypto.randomUUID();
      if (cost === 0) return ok({ reservationId, credits: 0 });
      const result = await db.transaction(async (tx): Promise<Result<Reservation, MeterError>> => {
        const s = scoped(tx, input.userId);
        let account = await s.creditAccount.lockForUpdate();
        if (!account) {
          await ensureFreeAccount(s, input.now);
          account = await s.creditAccount.lockForUpdate();
          if (!account) throw new Error("credit account was not created");
        }
        // A lapsed trial or free period rolls before anything is checked, so the
        // balance below is the one the account really has now.
        if (
          (await endTrialIfDue(s, input.now)) ||
          (await endLapsedIfDue(s, input.now)) ||
          (await rollPeriodIfDue(s, input.now))
        ) {
          account = (await s.creditAccount.lockForUpdate()) ?? account;
        }
        if (account.suspendedAt) return fail("suspended", "This account is suspended.");

        const dayStart = utcDayStart(input.now);
        const taskToday = await s.creditLedger.netToday(input.task, dayStart);
        // tts is capped in characters: net credits back to characters, plus this batch.
        const taskCapHit =
          input.task === "tts"
            ? (taskToday.credits * 1000) / TTS_CREDITS_PER_1000_CHARS + (input.units ?? 0) > TASK_DAILY_CAPS.tts
            : taskToday.reservations >= TASK_DAILY_CAPS[input.task];
        if (taskCapHit) return fail("cap_task_day", "The daily limit for this task is reached.");

        // A plan with no daily cap (Free) skips this check; its balance decides (D15).
        const plan = effectivePlan(await s.subscription.get(), input.now);
        const dailyCap = PLANS[plan].dailyCap;
        if (dailyCap > 0) {
          const today = await s.creditLedger.netToday(null, dayStart);
          if (today.credits + cost > dailyCap) return fail("cap_day", "The daily credit limit is reached.");
        }

        const day = utcDay(input.now);
        const cap = globalCap();
        if ((await globalUsage(tx, day)) + cost > cap) return fail("cap_global", "Writing is paused for today.");

        if (account.allowance + account.bonus < cost) return fail("no_credits", "Not enough credits.");

        if (!(await takeFromGlobalDay(tx, { day, amount: cost, cap }))) {
          return fail("cap_global", "Writing is paused for today.");
        }
        await debitCredits(s, {
          task: input.task,
          units: input.units,
          generationId: input.generationId ?? null,
          reservationId,
          amount: cost,
          now: input.now,
        });
        return ok({ reservationId, credits: cost });
      });
      if (!result.ok) logRefusal(result.code, input.task);
      return result;
    },
    async refund(db, input) {
      return db.transaction(async (tx): Promise<Result<{ refunded: number }, "not_found">> => {
        const s = scoped(tx, input.userId);
        const account = await s.creditAccount.lockForUpdate();
        if (!account) return fail("not_found", "No such reservation.");
        const rows =
          "reservationId" in input.ref
            ? await s.creditLedger.listByReservation(input.ref.reservationId)
            : await s.creditLedger.listByGeneration(input.ref.generationId);
        const groups = new Map<string, RefundGroup>();
        for (const row of rows) {
          if ((row.kind !== "debit" && row.kind !== "refund") || !row.reservationId) continue;
          let g = groups.get(row.reservationId);
          if (!g) {
            g = {
              reservationId: row.reservationId,
              generationId: row.generationId,
              task: row.task,
              debited: { allowance: 0, bonus: 0 },
              refunded: { allowance: 0, bonus: 0 },
              periodId: row.periodId,
              day: utcDay(row.createdAt),
            };
            groups.set(row.reservationId, g);
          }
          if (row.kind === "debit") {
            g.debited[row.bucket] += -row.delta;
            g.periodId = row.periodId;
            g.day = utcDay(row.createdAt);
            g.task = row.task;
          } else {
            g.refunded[row.bucket] += row.delta;
          }
        }
        const debitedGroups = [...groups.values()].filter((g) => g.debited.allowance + g.debited.bonus > 0);
        if (debitedGroups.length === 0) return fail("not_found", "No such reservation.");
        let total = 0;
        for (const g of debitedGroups) {
          const debited = g.debited.allowance + g.debited.bonus;
          const adjusted = withRefundedByDebitBucket(g, rows);
          const refundedAlready = adjusted.refunded.allowance + adjusted.refunded.bonus;
          const amount = Math.max(0, debited - (input.keepCredits ?? 0) - refundedAlready);
          const written = await refundRows(s, adjusted, amount, input.now);
          if (written > 0) await returnToGlobalDay(tx, { day: g.day, amount: written });
          total += written;
        }
        if (total > 0) {
          console.info("[credits]", JSON.stringify({ event: "refunded", credits: total }));
        }
        return ok({ refunded: total });
      });
    },
  };
}

let cachedDbMeter: Meter | undefined;

// The database meter when the credits switch is on, otherwise freeMeter: a
// self-hosted copy never reserves, never writes a credit row.
export function getMeter(): Meter {
  if (!features().credits) return freeMeter;
  cachedDbMeter ??= dbMeter();
  return cachedDbMeter;
}
