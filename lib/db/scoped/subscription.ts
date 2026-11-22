import { eq } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type SubscriptionRow = typeof schema.subscription.$inferSelect;
export type SubscriptionFields = Omit<
  typeof schema.subscription.$inferInsert,
  "userId" | "createdAt" | "updatedAt"
>;

// Read by anyone; written only through lib/billing/state.ts.
export function subscriptionQueries(db: Db, userId: string) {
  const table = schema.subscription;
  return {
    async get(): Promise<SubscriptionRow | null> {
      const [row] = await db.select().from(table).where(eq(table.userId, userId));
      return row ?? null;
    },
    async insert(values: SubscriptionFields): Promise<SubscriptionRow> {
      const fields = stripScopedKeys(values) as SubscriptionFields;
      const [row] = await db.insert(table).values({ ...fields, userId }).returning();
      return row;
    },
    async update(values: Partial<SubscriptionFields>): Promise<SubscriptionRow | null> {
      const fields = stripScopedKeys(values) as Partial<SubscriptionFields>;
      if (Object.keys(fields).length === 0) return this.get();
      const [row] = await db.update(table).set(fields).where(eq(table.userId, userId)).returning();
      return row ?? null;
    },
  };
}
