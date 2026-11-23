import { and, count, desc, eq, lt, sql } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type NotificationDeliveryRow = typeof schema.notificationDelivery.$inferSelect;
export type NotificationDeliveryFields = Omit<
  typeof schema.notificationDelivery.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

// Written only by lib/notify/write.ts (`recordDelivery`).
export function notificationDeliveryQueries(db: Db, userId: string) {
  const table = schema.notificationDelivery;
  return {
    async insert(values: NotificationDeliveryFields): Promise<NotificationDeliveryRow> {
      const fields = stripScopedKeys(values) as Record<string, unknown>;
      delete fields.id;
      const [row] = await db
        .insert(table)
        .values({ ...(fields as NotificationDeliveryFields), userId })
        .returning();
      return row;
    },
    async listRecent(channel: NotificationDeliveryRow["channel"], limit: number): Promise<NotificationDeliveryRow[]> {
      return db
        .select()
        .from(table)
        .where(and(eq(table.userId, userId), eq(table.channel, channel)))
        .orderBy(desc(table.createdAt), desc(table.id))
        .limit(limit);
    },
    async listAll(): Promise<NotificationDeliveryRow[]> {
      return db.select().from(table).where(eq(table.userId, userId)).orderBy(desc(table.createdAt), desc(table.id));
    },
    // Failed attempts at exactly this set of batches on one channel: the "five failed attempts" rule.
    async countFailedForIds(channel: NotificationDeliveryRow["channel"], ids: string[]): Promise<number> {
      const [row] = await db
        .select({ n: count() })
        .from(table)
        .where(
          and(
            eq(table.userId, userId),
            eq(table.channel, channel),
            eq(table.status, "failed"),
            sql`${table.notificationIds} = ${JSON.stringify(ids)}::jsonb`,
          ),
        );
      return row?.n ?? 0;
    },
    async deleteOlderThan(cutoff: Date): Promise<number> {
      const rows = await db
        .delete(table)
        .where(and(eq(table.userId, userId), lt(table.createdAt, cutoff)))
        .returning({ id: table.id });
      return rows.length;
    },
  };
}
