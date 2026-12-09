import { and, asc, eq } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type AskedQuestionRow = typeof schema.askedQuestion.$inferSelect;
export type AskedQuestionFields = Omit<typeof schema.askedQuestion.$inferInsert, "id" | "userId" | "createdAt" | "updatedAt">;

export function askedQuestionQueries(db: Db, userId: string) {
  const table = schema.askedQuestion;
  return {
    // A later debrief of the same round and question replaces how it went.
    async upsert(values: AskedQuestionFields): Promise<AskedQuestionRow> {
      const fields = stripScopedKeys(values);
      const [row] = await db
        .insert(table)
        .values({ ...fields, userId })
        .onConflictDoUpdate({
          target: [table.opportunityId, table.stageId, table.questionKey],
          // No user guard needed: the composite job key means a conflicting
          // row can only belong to the same user.
          set: {
            outcome: fields.outcome,
            askedAt: fields.askedAt,
            askedText: fields.askedText,
            debriefId: fields.debriefId ?? null,
            suggestionId: fields.suggestionId ?? null,
            updatedAt: new Date(),
          },
        })
        .returning();
      return row;
    },
    async listForOpportunity(opportunityId: string): Promise<AskedQuestionRow[]> {
      return db
        .select()
        .from(table)
        .where(and(eq(table.userId, userId), eq(table.opportunityId, opportunityId)))
        .orderBy(asc(table.askedAt), asc(table.id));
    },
    async listAll(): Promise<AskedQuestionRow[]> {
      return db.select().from(table).where(eq(table.userId, userId)).orderBy(asc(table.askedAt), asc(table.id));
    },
  };
}
