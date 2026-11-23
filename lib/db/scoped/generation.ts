import { and, count, desc, eq, isNotNull, lt } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type GenerationRow = typeof schema.generation.$inferSelect;
export type GenerationFields = Omit<
  typeof schema.generation.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

export function generationQueries(db: Db, userId: string) {
  const table = schema.generation;
  return {
    async insert(values: GenerationFields): Promise<GenerationRow> {
      const fields = stripScopedKeys(values) as Record<string, unknown>;
      delete fields.id;
      const [row] = await db
        .insert(table)
        .values({ ...(fields as GenerationFields), userId })
        .returning();
      return row;
    },
    async getById(id: string): Promise<GenerationRow | null> {
      const [row] = await db
        .select()
        .from(table)
        .where(and(eq(table.id, id), eq(table.userId, userId)));
      return row ?? null;
    },
    async update(id: string, values: Partial<GenerationFields>): Promise<GenerationRow | null> {
      const fields = stripScopedKeys(values) as Record<string, unknown>;
      delete fields.id;
      if (Object.keys(fields).length === 0) return this.getById(id);
      const [row] = await db
        .update(table)
        .set(fields)
        .where(and(eq(table.id, id), eq(table.userId, userId)))
        .returning();
      return row ?? null;
    },
    // Drops the draft or result body once it is saved, discarded or expired.
    async clearOutput(id: string): Promise<boolean> {
      const rows = await db
        .update(table)
        .set({ output: null })
        .where(and(eq(table.id, id), eq(table.userId, userId)))
        .returning({ id: table.id });
      return rows.length > 0;
    },
    async listAll(): Promise<GenerationRow[]> {
      return db
        .select()
        .from(table)
        .where(eq(table.userId, userId))
        .orderBy(table.startedAt);
    },
    // A run of the same request that is still going: the double click answer.
    async findRunningByHash(hash: string): Promise<GenerationRow | null> {
      const [row] = await db
        .select()
        .from(table)
        .where(and(eq(table.userId, userId), eq(table.status, "running"), eq(table.inputHash, hash)))
        .orderBy(desc(table.startedAt))
        .limit(1);
      return row ?? null;
    },
    async countRunning(): Promise<number> {
      const [row] = await db
        .select({ n: count() })
        .from(table)
        .where(and(eq(table.userId, userId), eq(table.status, "running")));
      return Number(row?.n ?? 0);
    },
    async listForOpportunity(opportunityId: string, limit: number): Promise<GenerationRow[]> {
      return db
        .select()
        .from(table)
        .where(and(eq(table.userId, userId), eq(table.opportunityId, opportunityId)))
        .orderBy(desc(table.startedAt))
        .limit(limit);
    },
    async listRunningOlderThan(cutoff: Date, limit: number): Promise<GenerationRow[]> {
      return db
        .select()
        .from(table)
        .where(and(eq(table.userId, userId), eq(table.status, "running"), lt(table.startedAt, cutoff)))
        .orderBy(table.startedAt)
        .limit(limit);
    },
    // An update that only lands while the row is still running, so a sweep and a
    // late finishing run cannot both settle (and both refund) the same row.
    async settleIfRunning(id: string, values: Partial<GenerationFields>): Promise<GenerationRow | null> {
      const fields = stripScopedKeys(values) as Record<string, unknown>;
      delete fields.id;
      const [row] = await db
        .update(table)
        .set(fields)
        .where(and(eq(table.id, id), eq(table.userId, userId), eq(table.status, "running")))
        .returning();
      return row ?? null;
    },
    // Clears the stored output of this task's rows started before `before`;
    // returns how many held one.
    async clearOutputsBefore(task: GenerationRow["task"], before: Date): Promise<number> {
      const rows = await db
        .update(table)
        .set({ output: null })
        .where(
          and(
            eq(table.userId, userId),
            eq(table.task, task),
            isNotNull(table.output),
            lt(table.startedAt, before),
          ),
        )
        .returning({ id: table.id });
      return rows.length;
    },
  };
}
