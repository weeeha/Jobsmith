// The only writer of credit_account and credit_ledger. Every function runs on
// the handle inside the caller's scope (the meter's transaction) and never opens
// a transaction of its own, so a credit movement and the row it pays for commit
// or roll back together.
import type { Scoped } from "@/lib/db/scoped";
import type { CreditAccountRow } from "@/lib/db/scoped/credit-account";
import type { CreditLedgerFields } from "@/lib/db/scoped/credit-ledger";
import { activeProvider } from "@/lib/billing/provider-name";
import { freePeriod } from "./period";
import type { MeteredTask } from "./costs";

export type GrantInput = {
  bucket: "allowance" | "bonus";
  amount: number;
  kind: "grant" | "comp" | "carry";
  ref: string | null;
  actor: "system" | "billing" | "admin";
  now: Date;
};

async function requireAccount(s: Scoped): Promise<CreditAccountRow> {
  const account = await s.creditAccount.get();
  if (!account) throw new Error("credit account missing");
  return account;
}

/**
 * Adds credits to one bucket and writes the matching ledger row. Returns false
 * and writes nothing when `ref` was already used for this user, so a replayed
 * webhook or a repeated tick cannot grant twice.
 */
export async function grantCredits(s: Scoped, input: GrantInput): Promise<boolean> {
  if (!Number.isInteger(input.amount) || input.amount <= 0) throw new Error("grant amount must be a positive integer");
  if (input.ref !== null && (await s.creditLedger.hasRef(input.ref))) return false;
  const account = await requireAccount(s);
  const next = {
    allowance: account.allowance + (input.bucket === "allowance" ? input.amount : 0),
    bonus: account.bonus + (input.bucket === "bonus" ? input.amount : 0),
  };
  await s.creditAccount.update(next);
  await s.creditLedger.insertMany([
    {
      kind: input.kind,
      bucket: input.bucket,
      delta: input.amount,
      periodId: account.periodId,
      ref: input.ref,
      balanceAfter: next.allowance + next.bonus,
      actor: input.actor,
      createdAt: input.now,
    },
  ]);
  return true;
}

export type DebitInput = {
  task: MeteredTask;
  units?: number;
  generationId: string | null;
  reservationId: string;
  amount: number;
  now: Date;
};

/**
 * Takes `amount` credits, allowance first and then bonus: one ledger row per
 * bucket touched, the same reservation id on each, `units` on the first row only
 * so a debit that touches two buckets is not counted twice. Throws when the
 * balance cannot cover it; the meter checks first and this is the last guard.
 */
export async function debitCredits(s: Scoped, input: DebitInput): Promise<{ rows: number }> {
  if (!Number.isInteger(input.amount) || input.amount <= 0) throw new Error("debit amount must be a positive integer");
  const account = await requireAccount(s);
  if (account.allowance + account.bonus < input.amount) throw new Error("debit exceeds the balance");
  const fromAllowance = Math.min(account.allowance, input.amount);
  const fromBonus = input.amount - fromAllowance;
  const next = { allowance: account.allowance - fromAllowance, bonus: account.bonus - fromBonus };
  await s.creditAccount.update(next);
  const rows: CreditLedgerFields[] = [];
  let running = account.allowance + account.bonus;
  const base = {
    kind: "debit",
    task: input.task,
    generationId: input.generationId,
    reservationId: input.reservationId,
    periodId: account.periodId,
    actor: "system",
    createdAt: input.now,
  } as const;
  if (fromAllowance > 0) {
    running -= fromAllowance;
    rows.push({ ...base, bucket: "allowance", delta: -fromAllowance, balanceAfter: running });
  }
  if (fromBonus > 0) {
    running -= fromBonus;
    rows.push({ ...base, bucket: "bonus", delta: -fromBonus, balanceAfter: running });
  }
  if (input.units !== undefined) rows[0].units = input.units;
  await s.creditLedger.insertMany(rows);
  return { rows: rows.length };
}

/**
 * Writes one `expire` row for whatever is left of the allowance and zeroes it.
 * Returns the amount; nothing is written for 0 or when `ref` was already used.
 */
export async function expireAllowance(
  s: Scoped,
  input: { ref: string | null; now: Date },
): Promise<number> {
  const account = await requireAccount(s);
  if (account.allowance === 0) return 0;
  if (input.ref !== null && (await s.creditLedger.hasRef(input.ref))) return 0;
  const left = account.allowance;
  await s.creditAccount.update({ allowance: 0 });
  await s.creditLedger.insertMany([
    {
      kind: "expire",
      bucket: "allowance",
      delta: -left,
      periodId: account.periodId,
      ref: input.ref,
      balanceAfter: account.bonus,
      actor: "system",
      createdAt: input.now,
    },
  ]);
  return left;
}

/**
 * Starts a new period: new id, dates and the allowance the period is sized to.
 * It moves no credits; a renewal grants them next, so those rows carry the new id.
 */
export async function setPeriod(
  s: Scoped,
  input: { start: Date; end: Date; allowance: number },
): Promise<string> {
  const periodId = crypto.randomUUID();
  await s.creditAccount.update({
    periodId,
    periodStart: input.start,
    periodEnd: input.end,
    periodAllowance: input.allowance,
  });
  return periodId;
}

/**
 * A Free account with no credits, for an account the trial hook missed (the
 * owner's account from before this cycle). It meets the paywall until the owner
 * comps credits. Creates only what is missing, so a second call changes nothing.
 */
export async function ensureFreeAccount(s: Scoped, now: Date): Promise<CreditAccountRow> {
  const existing = await s.creditAccount.get();
  if (existing) return existing;
  const period = freePeriod(now);
  if (!(await s.subscription.get())) {
    await s.subscription.insert({ provider: activeProvider(), plan: "free", status: "none" });
  }
  return s.creditAccount.insert({
    allowance: 0,
    bonus: 0,
    periodAllowance: 0,
    periodStart: period.start,
    periodEnd: period.end,
  });
}

/**
 * Starts a new free period when the current one has ended on a trial that has
 * lapsed or on a Free plan: the leftover allowance is expired (`expire:<period>`)
 * and the new period holds an allowance of 0. Paid plans renew through billing,
 * and a trial still inside its days is left alone, so this does nothing for them.
 * Returns whether a period was rolled.
 */
export async function rollPeriodIfDue(s: Scoped, now: Date): Promise<boolean> {
  const account = await s.creditAccount.get();
  if (!account || now.getTime() <= account.periodEnd.getTime()) return false;
  const sub = await s.subscription.get();
  const plan = sub?.plan ?? "free";
  if (plan === "standard" || plan === "plus") return false;
  if (plan === "trial" && !(sub?.trialEndsAt && now.getTime() > sub.trialEndsAt.getTime())) return false;
  await expireAllowance(s, { ref: `expire:${account.periodId}`, now });
  const period = freePeriod(now);
  await setPeriod(s, { start: period.start, end: period.end, allowance: 0 });
  return true;
}

/**
 * Moves whatever is left of the allowance into the bonus bucket, as two `carry`
 * rows: the allowance side with no ref and the bonus side with `ref`. A trial
 * that turns into a paid plan keeps its unused credits this way. Returns the
 * amount; writes nothing for 0 or when `ref` was already used.
 */
export async function carryToBonus(s: Scoped, input: { ref: string; now: Date }): Promise<number> {
  const account = await requireAccount(s);
  if (account.allowance === 0) return 0;
  if (await s.creditLedger.hasRef(input.ref)) return 0;
  const moved = account.allowance;
  const total = account.allowance + account.bonus;
  await s.creditAccount.update({ allowance: 0, bonus: account.bonus + moved });
  const base = { kind: "carry", periodId: account.periodId, actor: "billing", createdAt: input.now } as const;
  await s.creditLedger.insertMany([
    { ...base, bucket: "allowance", delta: -moved, ref: null, balanceAfter: total - moved },
    { ...base, bucket: "bonus", delta: moved, ref: input.ref, balanceAfter: total },
  ]);
  return moved;
}

/** Whether a paid plan has already put credits into the allowance of the current period. */
export async function hasBillingGrantInPeriod(s: Scoped): Promise<boolean> {
  const account = await requireAccount(s);
  const rows = await s.creditLedger.listAll();
  return rows.some(
    (r) => r.kind === "grant" && r.actor === "billing" && r.bucket === "allowance" && r.periodId === account.periodId && r.delta > 0,
  );
}

/**
 * A paid renewal: what is left of the old allowance expires, a new period starts
 * with the provider's dates, and the plan's credits are granted into it, the
 * grant row carrying `ref`. Returns false and writes nothing when `ref` was
 * already used, so a replayed invoice changes nothing.
 */
export async function renewAllowance(
  s: Scoped,
  input: { ref: string; credits: number; start: Date; end: Date; now: Date },
): Promise<boolean> {
  if (await s.creditLedger.hasRef(input.ref)) return false;
  await expireAllowance(s, { ref: `expire:${input.ref}`, now: input.now });
  await setPeriod(s, { start: input.start, end: input.end, allowance: input.credits });
  await grantCredits(s, { bucket: "allowance", amount: input.credits, kind: "grant", ref: input.ref, actor: "billing", now: input.now });
  return true;
}

/**
 * An upgrade inside a period: the difference between the two plans' credits goes
 * into the allowance at once and the period's size rises by the same amount.
 * Returns false when `ref` was already used.
 */
export async function grantUpgradeDifference(
  s: Scoped,
  input: { ref: string; amount: number; now: Date },
): Promise<boolean> {
  if (input.amount <= 0) return false;
  const granted = await grantCredits(s, { bucket: "allowance", amount: input.amount, kind: "grant", ref: input.ref, actor: "billing", now: input.now });
  if (!granted) return false;
  const account = await requireAccount(s);
  await s.creditAccount.update({ periodAllowance: account.periodAllowance + input.amount });
  return true;
}

export type RefundGroup = {
  reservationId: string;
  generationId: string | null;
  task: string | null;
  debited: { allowance: number; bonus: number };
  refunded: { allowance: number; bonus: number };
  periodId: string;
  // The UTC day of the debit, whose global total gets the credits back.
  day: string;
};

/**
 * Writes mirror rows (kind refund, positive delta, the reservation's id, task and
 * the debit's period id) for `amount` credits of one reservation, returning the
 * bonus part first. The allowance part goes back to `allowance` only while the
 * account is still in the debit's period; after a roll it is written to `bonus`,
 * so a refund can never inflate a new allowance. The split comes from the rows,
 * not from a recomputation, so a comp or a roll in between cannot skew it.
 */
export async function refundRows(
  s: Scoped,
  group: RefundGroup,
  amount: number,
  now: Date,
): Promise<number> {
  if (amount <= 0) return 0;
  const account = await requireAccount(s);
  const bonusLeft = Math.max(0, group.debited.bonus - group.refunded.bonus);
  const allowanceLeft = Math.max(0, group.debited.allowance - group.refunded.allowance);
  const toBonus = Math.min(amount, bonusLeft);
  const toAllowance = Math.min(amount - toBonus, allowanceLeft);
  const samePeriod = account.periodId === group.periodId;
  const next = {
    allowance: account.allowance + (samePeriod ? toAllowance : 0),
    bonus: account.bonus + toBonus + (samePeriod ? 0 : toAllowance),
  };
  await s.creditAccount.update(next);
  const base = {
    kind: "refund",
    task: group.task,
    reservationId: group.reservationId,
    generationId: group.generationId,
    periodId: group.periodId,
    actor: "system",
    createdAt: now,
  } as const;
  const rows: CreditLedgerFields[] = [];
  let running = account.allowance + account.bonus;
  if (toBonus > 0) {
    running += toBonus;
    rows.push({ ...base, bucket: "bonus", delta: toBonus, balanceAfter: running });
  }
  if (toAllowance > 0) {
    running += toAllowance;
    rows.push({ ...base, bucket: samePeriod ? "allowance" : "bonus", delta: toAllowance, balanceAfter: running });
  }
  await s.creditLedger.insertMany(rows);
  return toBonus + toAllowance;
}
