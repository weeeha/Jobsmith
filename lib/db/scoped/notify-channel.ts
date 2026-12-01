import { and, asc, eq } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type NotifyChannelRow = typeof schema.notifyChannel.$inferSelect;
export type NotifyChannelFields = Partial<Omit<typeof schema.notifyChannel.$inferInsert, "id" | "userId" | "channel" | "createdAt" | "updatedAt">>;

export function notifyChannelQueries(db: Db, userId: string) {
  const table = schema.notifyChannel;
  return {
    async get(channel: NotifyChannelRow["channel"]): Promise<NotifyChannelRow | null> {
      const [row] = await db.select().from(table).where(and(eq(table.userId, userId), eq(table.channel, channel)));
      return row ?? null;
    },
    async list(): Promise<NotifyChannelRow[]> {
      return db.select().from(table).where(eq(table.userId, userId)).orderBy(asc(table.channel));
    },
    async upsert(channel: NotifyChannelRow["channel"], values: NotifyChannelFields): Promise<NotifyChannelRow> {
      const fields = stripScopedKeys(values) as Record<string, unknown>;
      delete fields.id;
      delete fields.channel;
      const [row] = await db
        .insert(table)
        .values({ ...fields, userId, channel })
        .onConflictDoUpdate({ target: [table.userId, table.channel], set: { ...fields, updatedAt: new Date() } })
        .returning();
      return row;
    },
    async delete(channel: NotifyChannelRow["channel"]): Promise<boolean> {
      const rows = await db
        .delete(table)
        .where(and(eq(table.userId, userId), eq(table.channel, channel)))
        .returning({ id: table.id });
      return rows.length > 0;
    },
  };
}
