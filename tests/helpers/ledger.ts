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
