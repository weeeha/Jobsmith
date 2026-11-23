import { query } from "./hosted-account";

/**
 * Spends a stranger's credits down to `credits` the way the ledger records it:
 * one debit row for the difference dated two days back (so the daily cap does not see it), the account's allowance and the row's
 * balance_after adjusted together, so the ledger still sums to the balance.
 * Takes the allowance first, then bonus, like the real writer.
 */
export async function spendDownTo(email: string, credits: number): Promise<void> {
  const [account] = await query<{ user_id: string; allowance: number; bonus: number; period_id: string }>(
    `SELECT a.user_id, a.allowance, a.bonus, a.period_id FROM credit_account a JOIN "user" u ON u.id = a.user_id WHERE u.email = $1`,
    [email],
  );
  if (!account) throw new Error(`no credit account for ${email}`);
  const total = account.allowance + account.bonus;
  const spend = total - credits;
  if (spend <= 0) return;
  const fromAllowance = Math.min(account.allowance, spend);
  const fromBonus = spend - fromAllowance;
  const reservation = crypto.randomUUID();
  let running = total;
  if (fromAllowance > 0) {
    running -= fromAllowance;
    await query(
      `INSERT INTO credit_ledger (user_id, kind, bucket, delta, task, reservation_id, period_id, balance_after, actor, created_at)
       VALUES ($1, 'debit', 'allowance', $2, 'score_fit', $3, $4, $5, 'system', now() - interval '2 days')`,
      [account.user_id, -fromAllowance, reservation, account.period_id, running],
    );
  }
  if (fromBonus > 0) {
    running -= fromBonus;
    await query(
      `INSERT INTO credit_ledger (user_id, kind, bucket, delta, task, reservation_id, period_id, balance_after, actor, created_at)
       VALUES ($1, 'debit', 'bonus', $2, 'score_fit', $3, $4, $5, 'system', now() - interval '2 days')`,
      [account.user_id, -fromBonus, reservation, account.period_id, running],
    );
  }
  await query(`UPDATE credit_account SET allowance = allowance - $2, bonus = bonus - $3 WHERE user_id = $1`, [
    account.user_id,
    fromAllowance,
    fromBonus,
  ]);
}
