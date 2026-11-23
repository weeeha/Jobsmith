// The only cross-user reads of owned tables the tick makes, and only ids: the
// rows themselves are then handled one account at a time through a Scoped.
// Nothing here selects a text column.
import { and, desc, eq, lt } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";

export async function listStalledRunning(
  db: Db,
  cutoff: Date,
  limit: number,
): Promise<{ id: string; userId: string }[]> {
  return db
    .select({ id: schema.generation.id, userId: schema.generation.userId })
    .from(schema.generation)
    .where(and(eq(schema.generation.status, "running"), lt(schema.generation.startedAt, cutoff)))
    .orderBy(schema.generation.startedAt)
    .limit(limit);
}

// The accounts to compare against their ledger, most recently touched first.
export async function listRecentlyChangedAccounts(
  db: Db,
  limit: number,
): Promise<{ userId: string; allowance: number; bonus: number }[]> {
  return db
    .select({ userId: schema.creditAccount.userId, allowance: schema.creditAccount.allowance, bonus: schema.creditAccount.bonus })
    .from(schema.creditAccount)
    .orderBy(desc(schema.creditAccount.updatedAt))
    .limit(limit);
}
