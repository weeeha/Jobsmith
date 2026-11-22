import { eq, sql } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type CreditAccountRow = typeof schema.creditAccount.$inferSelect;
export type CreditAccountFields = Omit<
  typeof schema.creditAccount.$inferInsert,
  "userId" | "createdAt" | "updatedAt"
>;

// Written only by lib/credits/ledger.ts, inside the meter's transaction.
export function creditAccountQueries(db: Db, userId: string) {
  const table = schema.creditAccount;
  return {
    async get(): Promise<CreditAccountRow | null> {
      const [row] = await db.select().from(table).where(eq(table.userId, userId));
      return row ?? null;
    },
    // Takes the row lock that serializes every credit movement of this account.
    // Null when the account has none. Only meaningful inside a transaction.
    async lockForUpdate(): Promise<CreditAccountRow | null> {
      const [row] = await db
        .select()
        .from(table)
        .where(eq(table.userId, userId))
        .for("update");
      return row ?? null;
    },
    async insert(values: CreditAccountFields): Promise<CreditAccountRow> {
      const fields = stripScopedKeys(values) as CreditAccountFields;
      const [row] = await db.insert(table).values({ ...fields, userId }).returning();
      return row;
    },
    async update(values: Partial<CreditAccountFields>): Promise<CreditAccountRow | null> {
      const fields = stripScopedKeys(values) as Partial<CreditAccountFields>;
      if (Object.keys(fields).length === 0) return this.get();
      const [row] = await db
        .update(table)
        .set({ ...fields, updatedAt: sql`now()` as never })
        .where(eq(table.userId, userId))
        .returning();
      return row ?? null;
    },
  };
}
