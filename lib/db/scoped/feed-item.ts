import { and, asc, eq, inArray } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type FeedItemRow = typeof schema.feedItem.$inferSelect;
export type FeedItemFields = Omit<
  typeof schema.feedItem.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

export function feedItemQueries(db: Db, userId: string) {
  const table = schema.feedItem;
  const mine = (id: string) => and(eq(table.id, id), eq(table.userId, userId));
  return {
    async getById(id: string): Promise<FeedItemRow | null> {
      const [row] = await db.select().from(table).where(mine(id));
      return row ?? null;
    },
    async getBySourceExternal(sourceId: string, externalId: string): Promise<FeedItemRow | null> {
      const [row] = await db
        .select()
        .from(table)
        .where(and(eq(table.sourceId, sourceId), eq(table.externalId, externalId), eq(table.userId, userId)));
      return row ?? null;
    },
    async listBySource(sourceId: string): Promise<FeedItemRow[]> {
      return db
        .select()
        .from(table)
        .where(and(eq(table.sourceId, sourceId), eq(table.userId, userId)))
        .orderBy(asc(table.firstSeenAt), asc(table.id));
    },
    async insert(values: FeedItemFields): Promise<FeedItemRow> {
      const fields = stripScopedKeys(values) as Record<string, unknown>;
      delete fields.id;
      const [row] = await db
        .insert(table)
        .values({ ...(fields as FeedItemFields), userId })
        .returning();
      return row;
    },
    async update(id: string, values: Partial<FeedItemFields>): Promise<FeedItemRow | null> {
      const fields = stripScopedKeys(values) as Record<string, unknown>;
      delete fields.id;
      if (Object.keys(fields).length === 0) return this.getById(id);
      const [row] = await db
        .update(table)
        .set({ ...fields, updatedAt: new Date() })
        .where(mine(id))
        .returning();
      return row ?? null;
    },
    async deleteBySourceStates(sourceId: string, states: readonly FeedItemRow["state"][]): Promise<number> {
      if (states.length === 0) return 0;
      const rows = await db
        .delete(table)
        .where(and(eq(table.sourceId, sourceId), eq(table.userId, userId), inArray(table.state, [...states])))
        .returning({ id: table.id });
      return rows.length;
    },
  };
}
