import { and, asc, count, countDistinct, eq, inArray } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type PrepQuestionRow = typeof schema.prepQuestion.$inferSelect;
export type PrepQuestionFields = Omit<
  typeof schema.prepQuestion.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

/** A question with the job and document it came from, for Say it out loud. */
export type PrepQuestionWithSource = PrepQuestionRow & {
  slug: string;
  roleTitle: string;
  companyName: string;
  jobStatus: "active" | "closed";
  title: string;
};

export function prepQuestionQueries(db: Db, userId: string) {
  const table = schema.prepQuestion;
  return {
    async listForJob(opportunityId: string): Promise<PrepQuestionRow[]> {
      return db
        .select()
        .from(table)
        .where(and(eq(table.userId, userId), eq(table.opportunityId, opportunityId)))
        .orderBy(asc(table.artifactKey), asc(table.position));
    },
    async listForArtifactKey(opportunityId: string, artifactKey: string): Promise<PrepQuestionRow[]> {
      return db
        .select()
        .from(table)
        .where(
          and(eq(table.userId, userId), eq(table.opportunityId, opportunityId), eq(table.artifactKey, artifactKey)),
        )
        .orderBy(asc(table.position));
    },
    // Deletes every row of one document key in one job, then inserts the new
    // rows. An empty list only deletes. Run inside the caller's transaction so
    // a failed insert leaves the old rows in place.
    async replaceForArtifactKey(
      opportunityId: string,
      artifactKey: string,
      rows: PrepQuestionFields[],
    ): Promise<number> {
      await db
        .delete(table)
        .where(
          and(eq(table.userId, userId), eq(table.opportunityId, opportunityId), eq(table.artifactKey, artifactKey)),
        );
      if (rows.length === 0) return 0;
      const values = rows.map((r) => ({ ...stripScopedKeys(r), userId }));
      const inserted = await db.insert(table).values(values).returning({ id: table.id });
      return inserted.length;
    },
    async listByQuestionKey(questionKey: string): Promise<PrepQuestionRow[]> {
      return db
        .select()
        .from(table)
        .where(and(eq(table.userId, userId), eq(table.questionKey, questionKey)))
        .orderBy(asc(table.createdAt));
    },
    // Distinct jobs holding a row of each key, one grouped query. A key with
    // no row is absent from the map.
    async countJobsByQuestionKey(keys: string[]): Promise<Map<string, number>> {
      if (keys.length === 0) return new Map();
      const rows = await db
        .select({ questionKey: table.questionKey, n: countDistinct(table.opportunityId) })
        .from(table)
        .where(and(eq(table.userId, userId), inArray(table.questionKey, keys)))
        .groupBy(table.questionKey);
      return new Map(rows.map((r) => [r.questionKey, Number(r.n)]));
    },
    async countsByOpportunity(): Promise<Map<string, number>> {
      const rows = await db
        .select({ opportunityId: table.opportunityId, n: count() })
        .from(table)
        .where(eq(table.userId, userId))
        .groupBy(table.opportunityId);
      return new Map(rows.map((r) => [r.opportunityId, Number(r.n)]));
    },
    // Question keys per job, one entry per row, for Home's confidence line.
    async keysByOpportunity(): Promise<Map<string, string[]>> {
      const rows = await db
        .select({ opportunityId: table.opportunityId, questionKey: table.questionKey })
        .from(table)
        .where(eq(table.userId, userId));
      const out = new Map<string, string[]>();
      for (const r of rows) {
        const keys = out.get(r.opportunityId);
        if (keys) keys.push(r.questionKey);
        else out.set(r.opportunityId, [r.questionKey]);
      }
      return out;
    },
    // Every question of the user with its job, company and document title.
    // Ordering across jobs is the caller's; within a document, by position.
    async listAllWithSource(): Promise<PrepQuestionWithSource[]> {
      const rows = await db
        .select({
          q: table,
          slug: schema.opportunity.slug,
          roleTitle: schema.opportunity.roleTitle,
          jobStatus: schema.opportunity.status,
          companyName: schema.company.name,
          title: schema.artifact.title,
        })
        .from(table)
        .innerJoin(schema.opportunity, and(eq(schema.opportunity.userId, table.userId), eq(schema.opportunity.id, table.opportunityId)))
        .innerJoin(schema.company, and(eq(schema.company.userId, table.userId), eq(schema.company.id, schema.opportunity.companyId)))
        .innerJoin(schema.artifact, and(eq(schema.artifact.userId, table.userId), eq(schema.artifact.id, table.artifactId)))
        .where(eq(table.userId, userId))
        .orderBy(asc(table.artifactKey), asc(table.position));
      return rows.map((r) => ({ ...r.q, slug: r.slug, roleTitle: r.roleTitle, jobStatus: r.jobStatus, companyName: r.companyName, title: r.title }));
    },
    async listAll(): Promise<PrepQuestionRow[]> {
      return db
        .select()
        .from(table)
        .where(eq(table.userId, userId))
        .orderBy(asc(table.createdAt), asc(table.position));
    },
  };
}
