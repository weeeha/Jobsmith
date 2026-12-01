import { eq } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type TelegramLinkRow = typeof schema.telegramLink.$inferSelect;
export type TelegramLinkFields = Partial<Omit<typeof schema.telegramLink.$inferInsert, "userId" | "createdAt" | "updatedAt">>;

export function telegramLinkQueries(db: Db, userId: string) {
  const table = schema.telegramLink;
  return {
    async get(): Promise<TelegramLinkRow | null> {
      const [row] = await db.select().from(table).where(eq(table.userId, userId));
      return row ?? null;
    },
    async upsert(values: TelegramLinkFields): Promise<TelegramLinkRow> {
      const fields = stripScopedKeys(values) as Record<string, unknown>;
      const [row] = await db
        .insert(table)
        .values({ ...fields, userId })
        .onConflictDoUpdate({ target: table.userId, set: { ...fields, updatedAt: new Date() } })
        .returning();
      return row;
    },
    // Unlinking: the chat and any code are forgotten, the row stays as `unlinked`.
    async clearChat(): Promise<TelegramLinkRow | null> {
      const [row] = await db
        .update(table)
        .set({ status: "unlinked", chatId: null, codeHash: null, codeExpiresAt: null, updatedAt: new Date() })
        .where(eq(table.userId, userId))
        .returning();
      return row ?? null;
    },
  };
}
