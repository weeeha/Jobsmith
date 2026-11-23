import { and, asc, count, desc, eq, gt, isNull, max } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type NotificationRow = typeof schema.notification.$inferSelect;
export type NotificationFields = Omit<
  typeof schema.notification.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt" | "readAt"
>;

// A notification never changes after insert except `read_at`: this file has no other update.
export function notificationQueries(db: Db, userId: string) {
  const table = schema.notification;
  const mine = (id: string) => and(eq(table.id, id), eq(table.userId, userId));
  return {
    async insert(values: NotificationFields & { createdAt?: Date }): Promise<NotificationRow> {
      const fields = stripScopedKeys(values) as Record<string, unknown>;
      delete fields.id;
      delete fields.readAt;
      // The batch's own clock (the pass's `now`), so `sent_through` and the hourly rule read one time.
      const createdAt = values.createdAt;
      const [row] = await db
        .insert(table)
        .values({ ...(fields as NotificationFields), userId, ...(createdAt ? { createdAt } : {}) })
        .returning();
      return row;
    },
    async getById(id: string): Promise<NotificationRow | null> {
      const [row] = await db.select().from(table).where(mine(id));
      return row ?? null;
    },
    async listRecent(limit: number): Promise<NotificationRow[]> {
      return db.select().from(table).where(eq(table.userId, userId)).orderBy(desc(table.createdAt), desc(table.id)).limit(limit);
    },
    async listAll(): Promise<NotificationRow[]> {
      return db.select().from(table).where(eq(table.userId, userId)).orderBy(asc(table.createdAt), asc(table.id));
    },
    async unreadCount(): Promise<number> {
      const [row] = await db
        .select({ n: count() })
        .from(table)
        .where(and(eq(table.userId, userId), isNull(table.readAt)));
      return row?.n ?? 0;
    },
    async markRead(id: string, now: Date): Promise<boolean> {
      const rows = await db
        .update(table)
        .set({ readAt: now })
        .where(and(mine(id), isNull(table.readAt)))
        .returning({ id: table.id });
      return rows.length > 0;
    },
    async markAllRead(now: Date): Promise<number> {
      const rows = await db
        .update(table)
        .set({ readAt: now })
        .where(and(eq(table.userId, userId), isNull(table.readAt)))
        .returning({ id: table.id });
      return rows.length;
    },
    // Batches of one kind created after a moment, oldest first: what a channel still has to send.
    async listCreatedAfter(after: Date | null, kind: string): Promise<NotificationRow[]> {
      return db
        .select()
        .from(table)
        .where(and(eq(table.userId, userId), eq(table.kind, kind), after ? gt(table.createdAt, after) : undefined))
        .orderBy(asc(table.createdAt), asc(table.id));
    },
    async newestCreatedAt(kind?: string): Promise<Date | null> {
      const [row] = await db
        .select({ at: max(table.createdAt) })
        .from(table)
        .where(and(eq(table.userId, userId), kind ? eq(table.kind, kind) : undefined));
      return row?.at ?? null;
    },
  };
}
