// The owner's global daily spend guard: one row per UTC day in usage_day, moved by
// single statements so parallel reservations cannot overshoot the cap.
import { sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";

type Rows = { rows: Record<string, unknown>[] };

/**
 * Adds `amount` to the day's total only when the result stays within `cap`.
 * One INSERT ... ON CONFLICT DO UPDATE ... WHERE ... RETURNING, so the check and
 * the add are one atomic step; false when nothing was added.
 */
export async function takeFromGlobalDay(
  db: Db,
  input: { day: string; amount: number; cap: number },
): Promise<boolean> {
  if (input.amount > input.cap) return false;
  const result = (await db.execute(sql`
    INSERT INTO usage_day (day, credits) VALUES (${input.day}, ${input.amount})
    ON CONFLICT (day) DO UPDATE SET credits = usage_day.credits + ${input.amount}
    WHERE usage_day.credits + ${input.amount} <= ${input.cap}
    RETURNING credits
  `)) as unknown as Rows;
  return result.rows.length > 0;
}

/** Puts credits back (a refund of that day's reservation); never below zero. */
export async function returnToGlobalDay(db: Db, input: { day: string; amount: number }): Promise<void> {
  await db.execute(sql`
    UPDATE usage_day SET credits = GREATEST(credits - ${input.amount}, 0) WHERE day = ${input.day}
  `);
}

/** True only for the first caller of a day, so the cap alert goes out once. */
export async function claimCapAlert(db: Db, day: string): Promise<boolean> {
  const result = (await db.execute(sql`
    INSERT INTO usage_day (day, credits, alerted_at) VALUES (${day}, 0, now())
    ON CONFLICT (day) DO UPDATE SET alerted_at = now() WHERE usage_day.alerted_at IS NULL
    RETURNING day
  `)) as unknown as Rows;
  return result.rows.length > 0;
}

export async function globalUsage(db: Db, day: string): Promise<number> {
  const result = (await db.execute(sql`SELECT credits FROM usage_day WHERE day = ${day}`)) as unknown as Rows;
  return Number(result.rows[0]?.credits ?? 0);
}
