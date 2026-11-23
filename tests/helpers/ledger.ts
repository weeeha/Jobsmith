import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db/client";
import { scoped } from "@/lib/db/scoped";

// For every credit account: the ledger rows sum to the balance per bucket, and the
// newest row's balance_after is the whole balance. Names the user id when not.
export async function assertLedgerMatchesBalance(db: Db): Promise<void> {
  const accounts = await db.select().from(schema.creditAccount);
  for (const account of accounts) {
    const s = scoped(db, account.userId);
    const sums = await s.creditLedger.sumDeltas();
    if (sums.allowance !== account.allowance || sums.bonus !== account.bonus) {
      throw new Error(
        `ledger does not match balance for user ${account.userId}: ledger allowance ${sums.allowance} bonus ${sums.bonus}, account allowance ${account.allowance} bonus ${account.bonus}`,
      );
    }
    const [newest] = await s.creditLedger.listRecent(1);
    const total = account.allowance + account.bonus;
    if (newest && newest.balanceAfter !== total) {
      throw new Error(
        `newest ledger row of user ${account.userId} says balance ${newest.balanceAfter}, account holds ${total}`,
      );
    }
    if (!newest && total !== 0) {
      throw new Error(`user ${account.userId} holds ${total} credits with no ledger rows`);
    }
  }
  // Rows with no account at all would be an orphan.
  const owners = new Set(accounts.map((a) => a.userId));
  const rows = await db.select({ userId: schema.creditLedger.userId }).from(schema.creditLedger);
  for (const r of rows) {
    if (!owners.has(r.userId)) throw new Error(`ledger rows exist for user ${r.userId} with no credit account`);
  }
}

export const T0 = new Date("2026-11-10T10:00:00Z");

// A user with a subscription and a credit account holding exactly these balances,
// built through the real writers so the ledger sum matches.
type SeedOptions = { allowance?: number; bonus?: number; plan?: "trial" | "free" | "standard" | "plus"; now?: Date };

export async function seedCredits(
  db: Db,
  email: string,
  opts: SeedOptions = {},
): Promise<{ userId: string; s: ReturnType<typeof scoped> }> {
  const { createTestUser } = await import("./db");
  const user = await createTestUser(db, email);
  return seedCreditsFor(db, user.id, opts);
}

// The same for a user that already exists.
export async function seedCreditsFor(
  db: Db,
  userId: string,
  opts: SeedOptions = {},
): Promise<{ userId: string; s: ReturnType<typeof scoped> }> {
  const { grantCredits } = await import("@/lib/credits/ledger");
  const now = opts.now ?? T0;
  const user = { id: userId };
  const s = scoped(db, user.id);
  const plan = opts.plan ?? "trial";
  await s.subscription.insert({
    provider: "fake",
    plan,
    status: plan === "trial" ? "trialing" : plan === "free" ? "none" : "active",
    trialEndsAt: plan === "trial" ? new Date(now.getTime() + 14 * 86_400_000) : null,
    currentPeriodEnd: plan === "standard" || plan === "plus" ? new Date(now.getTime() + 30 * 86_400_000) : null,
  });
  await s.creditAccount.insert({
    allowance: 0,
    bonus: 0,
    periodAllowance: opts.allowance ?? 0,
    periodStart: now,
    periodEnd: new Date(now.getTime() + (plan === "trial" ? 14 : 30) * 86_400_000),
  });
  if (opts.allowance) await grantCredits(s, { bucket: "allowance", amount: opts.allowance, kind: "grant", ref: null, actor: "system", now });
  if (opts.bonus) await grantCredits(s, { bucket: "bonus", amount: opts.bonus, kind: "comp", ref: null, actor: "admin", now });
  return { userId: user.id, s };
}
