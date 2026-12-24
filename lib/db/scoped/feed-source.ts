import { and, asc, count, eq, isNull, lt, ne, or } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type FeedSourceRow = typeof schema.feedSource.$inferSelect;
export type FeedSourceFields = Omit<
  typeof schema.feedSource.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

export type FeedSourceScanFields = Partial<
  Pick<
    FeedSourceFields,
    | "lastScanAt"
    | "lastSuccessAt"
    | "health"
    | "errorCode"
    | "consecutiveFailures"
    | "etag"
    | "lastModified"
    | "robotsCheckedAt"
    | "robotsAllowed"
    | "listedCount"
    | "nextScanAt"
  >
>;

export function feedSourceQueries(db: Db, userId: string) {
  const table = schema.feedSource;
  const mine = (id: string) => and(eq(table.id, id), eq(table.userId, userId));
  return {
    async getById(id: string): Promise<FeedSourceRow | null> {
      const [row] = await db.select().from(table).where(mine(id));
      return row ?? null;
    },
    async getByCompanyId(companyId: string): Promise<FeedSourceRow | null> {
      const [row] = await db
        .select()
        .from(table)
        .where(and(eq(table.companyId, companyId), eq(table.userId, userId)));
      return row ?? null;
    },
    async list(): Promise<FeedSourceRow[]> {
      return db.select().from(table).where(eq(table.userId, userId)).orderBy(asc(table.createdAt), asc(table.id));
    },
    // Company sources that are switched on: what counts against the tracked-company limit.
    async countCompanySources(): Promise<number> {
      const [row] = await db
        .select({ n: count() })
        .from(table)
        .where(and(eq(table.userId, userId), eq(table.kind, "company"), eq(table.enabled, true)));
      return row?.n ?? 0;
    },
    // Feeds and presets: what counts against the other-sources limit (tracked companies do not).
    async countOtherSources(): Promise<number> {
      const [row] = await db
        .select({ n: count() })
        .from(table)
        .where(and(eq(table.userId, userId), ne(table.kind, "company")));
      return row?.n ?? 0;
    },
    async findOther(kind: FeedSourceRow["kind"], url: string | null, params: Record<string, string>): Promise<FeedSourceRow | null> {
      const rows = await db.select().from(table).where(and(eq(table.userId, userId), eq(table.kind, kind)));
      // Sorted: jsonb gives keys back in its own order, not the order they were written in.
      const keyOf = (p: object) => JSON.stringify(Object.entries(p).sort(([a], [b]) => (a < b ? -1 : 1)));
      const key = keyOf(params);
      return rows.find((r) => (url !== null ? r.url === url : keyOf(r.params ?? {}) === key)) ?? null;
    },
    // Everything the user owns in this table, for the export.
    async listAll(): Promise<FeedSourceRow[]> {
      return db.select().from(table).where(eq(table.userId, userId)).orderBy(asc(table.createdAt), asc(table.id));
    },
    async insert(values: FeedSourceFields): Promise<FeedSourceRow> {
      const fields = stripScopedKeys(values) as Record<string, unknown>;
      delete fields.id;
      const [row] = await db
        .insert(table)
        .values({ ...(fields as FeedSourceFields), userId })
        .returning();
      return row;
    },
    async update(id: string, values: Partial<FeedSourceFields>): Promise<FeedSourceRow | null> {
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
    // The scan result columns, written in one update; the lease is left alone.
    async recordScan(id: string, fields: FeedSourceScanFields): Promise<FeedSourceRow | null> {
      return this.update(id, fields);
    },
    // True when an enabled, readable source of this user is more than `minutes` past its next scan
    // (not snoozed, not unsupported): the Home fallback's trigger.
    async overdueFor(now: Date, minutes: number): Promise<boolean> {
      const cutoff = new Date(now.getTime() - minutes * 60_000);
      const rows = await db
        .select({ id: table.id })
        .from(table)
        .where(
          and(
            eq(table.userId, userId),
            eq(table.enabled, true),
            ne(table.health, "unsupported"),
            or(isNull(table.snoozedUntil), lt(table.snoozedUntil, now)),
            lt(table.nextScanAt, cutoff),
          ),
        )
        .limit(1);
      return rows.length > 0;
    },
    async delete(id: string): Promise<boolean> {
      const rows = await db.delete(table).where(mine(id)).returning({ id: table.id });
      return rows.length > 0;
    },
    // One statement, so two overlapping clocks cannot both win: the row comes
    // back only for the caller whose update matched.
    async takeLease(id: string, now: Date, until: Date): Promise<boolean> {
      const rows = await db
        .update(table)
        .set({ leaseUntil: until })
        .where(
          and(
            mine(id),
            or(isNull(table.leaseUntil), lt(table.leaseUntil, now)),
          ),
        )
        .returning({ id: table.id });
      return rows.length > 0;
    },
    async clearLease(id: string): Promise<void> {
      await db.update(table).set({ leaseUntil: null }).where(mine(id));
    },
  };
}

