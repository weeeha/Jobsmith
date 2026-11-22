import type { Db } from "@/lib/db/client";
import { fail, ok, type Result } from "@/lib/result";
import { scoped } from "@/lib/db/scoped";
import { effectivePlan, PLANS } from "@/lib/billing/plans";
import { env } from "@/lib/env";
import {
  costOf,
  DEFAULT_GLOBAL_DAILY_CAP,
  TASK_DAILY_CAPS,
  TTS_CREDITS_PER_1000_CHARS,
  type MeteredTask,
} from "./costs";
import { debitCredits, ensureFreeAccount } from "./ledger";
import { globalUsage, takeFromGlobalDay } from "./global-day";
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
    async refund() {
      // The refund arrives with the next task.
      return fail("not_found", "Refunds are not built yet.");
    },
  };
}

// The database meter replaces freeMeter when the switch is on (credits milestone).
export function getMeter(): Meter {
  return freeMeter;
}
