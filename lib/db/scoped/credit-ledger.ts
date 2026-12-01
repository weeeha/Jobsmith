import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";
import type { MeteredTask } from "@/lib/credits/costs";

export type CreditLedgerRow = typeof schema.creditLedger.$inferSelect;
export type CreditLedgerFields = Omit<typeof schema.creditLedger.$inferInsert, "id" | "userId">;

// Rows written in the same millisecond (one debit touching two buckets, or a fixed
// test clock) share created_at; the heap position of an append-only table keeps
// them in the order they were written.
const NEWEST_FIRST = [desc(schema.creditLedger.createdAt), sql`ctid desc`] as const;
const OLDEST_FIRST = [asc(schema.creditLedger.createdAt), sql`ctid asc`] as const;

// Append-only. Written only by lib/credits/ledger.ts; there is no update or delete.
export function creditLedgerQueries(db: Db, userId: string) {
  const table = schema.creditLedger;
  return {
    async insertMany(rows: CreditLedgerFields[]): Promise<CreditLedgerRow[]> {
      if (rows.length === 0) return [];
      const values = rows.map((r) => {
        // stripScopedKeys drops createdAt, which the caller sets from its own clock here.
        const fields = { ...stripScopedKeys(r), createdAt: r.createdAt } as Record<string, unknown>;
        delete fields.id;
        if (fields.createdAt === undefined) delete fields.createdAt;
        return { ...(fields as CreditLedgerFields), userId };
      });
      // One statement per row so created_at keeps the order the rows were given in.
      const out: CreditLedgerRow[] = [];
      for (const v of values) {
        const [row] = await db.insert(table).values(v).returning();
        out.push(row);
      }
      return out;
    },
    async listRecent(limit: number): Promise<CreditLedgerRow[]> {
      return db
        .select()
        .from(table)
        .where(eq(table.userId, userId))
        .orderBy(...NEWEST_FIRST)
        .limit(limit);
    },
    async listAll(): Promise<CreditLedgerRow[]> {
      return db
        .select()
        .from(table)
        .where(eq(table.userId, userId))
        .orderBy(...OLDEST_FIRST);
    },
    async listByReservation(reservationId: string): Promise<CreditLedgerRow[]> {
      return db
        .select()
        .from(table)
        .where(and(eq(table.userId, userId), eq(table.reservationId, reservationId)))
        .orderBy(...OLDEST_FIRST);
    },
    async listByGeneration(generationId: string): Promise<CreditLedgerRow[]> {
      return db
        .select()
        .from(table)
        .where(and(eq(table.userId, userId), eq(table.generationId, generationId)))
        .orderBy(...OLDEST_FIRST);
    },
    async hasRef(ref: string): Promise<boolean> {
      const rows = await db
        .select({ id: table.id })
        .from(table)
        .where(and(eq(table.userId, userId), eq(table.ref, ref)))
        .limit(1);
      return rows.length > 0;
    },
    async sumDeltas(): Promise<{ allowance: number; bonus: number }> {
      const rows = await db
        .select({ bucket: table.bucket, total: sql<string>`coalesce(sum(${table.delta}), 0)` })
        .from(table)
        .where(eq(table.userId, userId))
        .groupBy(table.bucket);
      const out = { allowance: 0, bonus: 0 };
      for (const r of rows) out[r.bucket] = Number(r.total);
      return out;
    },
    // Reservations since the start of the UTC day whose debit and refund rows net
    // below zero: a fully refunded run does not count toward a cap (a provider
    // outage must not lock a user out for the day).
    async netToday(
      task: MeteredTask | null,
      dayStartUtc: Date,
    ): Promise<{ reservations: number; credits: number }> {
      const conditions = [
        eq(table.userId, userId),
        gte(table.createdAt, dayStartUtc),
        sql`${table.kind} in ('debit', 'refund')`,
        sql`${table.reservationId} is not null`,
      ];
      if (task) conditions.push(eq(table.task, task));
      const nets = await db
        .select({ net: sql<string>`sum(${table.delta})` })
        .from(table)
        .where(and(...conditions))
        .groupBy(table.reservationId);
      let reservations = 0;
      let credits = 0;
      for (const n of nets) {
        const net = Number(n.net);
        if (net < 0) {
          reservations += 1;
          credits += -net;
        }
      }
      return { reservations, credits };
    },
    async listUsage(since: Date): Promise<CreditLedgerRow[]> {
      return db
        .select()
        .from(table)
        .where(and(eq(table.userId, userId), gte(table.createdAt, since)))
        .orderBy(...NEWEST_FIRST);
    },
  };
}
