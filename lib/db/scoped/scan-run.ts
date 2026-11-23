import { and, desc, eq, inArray, max } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type ScanRunRow = typeof schema.scanRun.$inferSelect;
export type ScanRunFields = Omit<
  typeof schema.scanRun.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

export function scanRunQueries(db: Db, userId: string) {
  const table = schema.scanRun;
  return {
    async insert(values: ScanRunFields): Promise<ScanRunRow> {
      const fields = stripScopedKeys(values) as Record<string, unknown>;
      delete fields.id;
      const [row] = await db
        .insert(table)
        .values({ ...(fields as ScanRunFields), userId })
        .returning();
      return row;
    },
    async listForSource(sourceId: string, limit: number): Promise<ScanRunRow[]> {
      return db
        .select()
        .from(table)
        .where(and(eq(table.sourceId, sourceId), eq(table.userId, userId)))
        .orderBy(desc(table.startedAt))
        .limit(limit);
    },
    async latestStartedAt(sourceId: string, triggers: readonly ScanRunRow["trigger"][]): Promise<Date | null> {
      if (triggers.length === 0) return null;
      const [row] = await db
        .select({ at: max(table.startedAt) })
        .from(table)
        .where(and(eq(table.sourceId, sourceId), eq(table.userId, userId), inArray(table.trigger, [...triggers])));
      return row?.at ?? null;
    },
  };
}
