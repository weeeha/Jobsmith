import { and, asc, eq } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";

export function speakCheckQueries(db: Db, userId: string) {
  const table = schema.speakCheck;
  return {
    async listKeys(): Promise<Set<string>> {
      const rows = await db.select({ itemKey: table.itemKey }).from(table).where(eq(table.userId, userId));
      return new Set(rows.map((r) => r.itemKey));
    },
    async set(itemKey: string, checked: boolean, at: Date): Promise<void> {
      if (!checked) {
        await db.delete(table).where(and(eq(table.userId, userId), eq(table.itemKey, itemKey)));
        return;
      }
      await db.insert(table).values({ userId, itemKey, checkedAt: at }).onConflictDoNothing();
    },
    async listForExport(): Promise<{ itemKey: string; checkedAt: Date }[]> {
      return db
        .select({ itemKey: table.itemKey, checkedAt: table.checkedAt })
        .from(table)
        .where(eq(table.userId, userId))
        .orderBy(asc(table.checkedAt), asc(table.itemKey));
    },
  };
}
