import { and, asc, desc, eq, inArray, lt, max } from "drizzle-orm";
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
    // Everything the user owns in this table, for the export.
    async listAll(): Promise<ScanRunRow[]> {
      return db.select().from(table).where(eq(table.userId, userId)).orderBy(asc(table.startedAt), asc(table.id));
    },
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
    // At most `limit` rows per call, oldest first.
    async deleteOlderThan(cutoff: Date, limit: number): Promise<number> {
      const rows = await db
        .select({ id: table.id })
        .from(table)
        .where(and(eq(table.userId, userId), lt(table.startedAt, cutoff)))
        .orderBy(asc(table.startedAt))
        .limit(limit);
      if (rows.length === 0) return 0;
      const deleted = await db
        .delete(table)
        .where(and(eq(table.userId, userId), inArray(table.id, rows.map((r) => r.id))))
        .returning({ id: table.id });
      return deleted.length;
    },
    // The newest start among this user's runs of the named triggers, over every source.
    async latestStartedAtForUser(triggers: readonly ScanRunRow["trigger"][]): Promise<Date | null> {
      if (triggers.length === 0) return null;
      const [row] = await db
        .select({ at: max(table.startedAt) })
        .from(table)
        .where(and(eq(table.userId, userId), inArray(table.trigger, [...triggers])));
      return row?.at ?? null;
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
