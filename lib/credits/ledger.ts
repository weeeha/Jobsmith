// The only writer of credit_account and credit_ledger. Every function runs on
// the handle inside the caller's scope (the meter's transaction) and never opens
// a transaction of its own, so a credit movement and the row it pays for commit
// or roll back together.
import type { Scoped } from "@/lib/db/scoped";
import type { CreditAccountRow } from "@/lib/db/scoped/credit-account";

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
