import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type DebriefSuggestionRow = typeof schema.debriefSuggestion.$inferSelect;
export type DebriefSuggestionFields = Omit<
  typeof schema.debriefSuggestion.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

export function debriefSuggestionQueries(db: Db, userId: string) {
  const table = schema.debriefSuggestion;
  return {
    async getById(id: string): Promise<DebriefSuggestionRow | null> {
      const [row] = await db.select().from(table).where(and(eq(table.userId, userId), eq(table.id, id)));
      return row ?? null;
    },
    // Grouped as the review page shows them: by the debrief's creation, then position.
    async listForDebriefs(debriefIds: string[]): Promise<DebriefSuggestionRow[]> {
      if (debriefIds.length === 0) return [];
      const rows = await db
        .select({ suggestion: table })
        .from(table)
        .innerJoin(schema.debrief, and(eq(schema.debrief.userId, table.userId), eq(schema.debrief.id, table.debriefId)))
        .where(and(eq(table.userId, userId), inArray(table.debriefId, debriefIds)))
        .orderBy(asc(schema.debrief.createdAt), asc(schema.debrief.id), asc(table.position));
      return rows.map((r) => r.suggestion);
    },
    // What the user already decided about this job, so a re-pushed file proposes nothing twice.
    async listDecidedFingerprints(opportunityId: string): Promise<Set<string>> {
      const rows = await db
        .select({ fingerprint: table.fingerprint })
        .from(table)
        .where(
          and(
            eq(table.userId, userId),
            eq(table.opportunityId, opportunityId),
            inArray(table.status, ["accepted", "rejected"]),
          ),
        );
      return new Set(rows.map((r) => r.fingerprint));
    },
    // -1 when the debrief has none, so the next position is always max + 1.
    async maxPosition(debriefId: string): Promise<number> {
      const [row] = await db
        .select({ max: sql<number | null>`max(${table.position})` })
        .from(table)
        .where(and(eq(table.userId, userId), eq(table.debriefId, debriefId)));
      return row?.max ?? -1;
    },
    async insertMany(values: DebriefSuggestionFields[]): Promise<DebriefSuggestionRow[]> {
      if (values.length === 0) return [];
      return db
        .insert(table)
        .values(values.map((v) => ({ ...stripScopedKeys(v), userId })))
        .returning();
    },
    async update(id: string, values: Partial<DebriefSuggestionFields>): Promise<DebriefSuggestionRow | null> {
      const [row] = await db
        .update(table)
        .set({ ...stripScopedKeys(values), updatedAt: new Date() })
        .where(and(eq(table.id, id), eq(table.userId, userId)))
        .returning();
      return row ?? null;
    },
    // A decision lands only while the row is unapplied, so one that races Apply changes nothing.
    async updateUnapplied(id: string, values: Partial<DebriefSuggestionFields>): Promise<DebriefSuggestionRow | null> {
      const [row] = await db
        .update(table)
        .set({ ...stripScopedKeys(values), updatedAt: new Date() })
        .where(and(eq(table.id, id), eq(table.userId, userId), isNull(table.appliedAt)))
        .returning();
      return row ?? null;
    },
    async updateManyUnapplied(ids: string[], values: Partial<DebriefSuggestionFields>): Promise<number> {
      if (ids.length === 0) return 0;
      const rows = await db
        .update(table)
        .set({ ...stripScopedKeys(values), updatedAt: new Date() })
        .where(and(eq(table.userId, userId), inArray(table.id, ids), isNull(table.appliedAt)))
        .returning({ id: table.id });
      return rows.length;
    },
    async updateMany(ids: string[], values: Partial<DebriefSuggestionFields>): Promise<number> {
      if (ids.length === 0) return 0;
      const rows = await db
        .update(table)
        .set({ ...stripScopedKeys(values), updatedAt: new Date() })
        .where(and(eq(table.userId, userId), inArray(table.id, ids)))
        .returning({ id: table.id });
      return rows.length;
    },
    // A newer debrief of the same round replaces what is still undecided.
    async supersedePendingForStage(opportunityId: string, stageId: string, keepDebriefId?: string): Promise<number> {
      const rows = await db
        .update(table)
        .set({ status: "superseded", updatedAt: new Date() })
        .where(
          and(
            eq(table.userId, userId),
            eq(table.opportunityId, opportunityId),
            eq(table.stageId, stageId),
            eq(table.status, "pending"),
            keepDebriefId ? ne(table.debriefId, keepDebriefId) : undefined,
          ),
        )
        .returning({ id: table.id });
      return rows.length;
    },
    async supersedePendingForDebriefs(debriefIds: string[]): Promise<number> {
      if (debriefIds.length === 0) return 0;
      const rows = await db
        .update(table)
        .set({ status: "superseded", updatedAt: new Date() })
        .where(and(eq(table.userId, userId), inArray(table.debriefId, debriefIds), eq(table.status, "pending")))
        .returning({ id: table.id });
      return rows.length;
    },
    // A retyped quick form replaces the form rows the user accepted but has not applied.
    async supersedeUnappliedForm(debriefIds: string[]): Promise<number> {
      if (debriefIds.length === 0) return 0;
      const rows = await db
        .update(table)
        .set({ status: "superseded", updatedAt: new Date() })
        .where(
          and(
            eq(table.userId, userId),
            inArray(table.debriefId, debriefIds),
            eq(table.analyzer, "form"),
            eq(table.status, "accepted"),
            isNull(table.appliedAt),
          ),
        )
        .returning({ id: table.id });
      return rows.length;
    },
    async listAll(): Promise<DebriefSuggestionRow[]> {
      return db
        .select()
        .from(table)
        .where(eq(table.userId, userId))
        .orderBy(asc(table.createdAt), asc(table.position));
    },
  };
}
