import { and, asc, eq } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type SpeakItemFields = Omit<typeof schema.speakItem.$inferInsert, "id" | "userId" | "createdAt" | "updatedAt">;
export type SpeakItemRow = typeof schema.speakItem.$inferSelect & {
  slug: string;
  roleTitle: string;
  companyName: string;
  closedAt: Date | null;
  title: string;
  sheetUpdatedAt: Date;
};

export function speakItemQueries(db: Db, userId: string) {
  const table = schema.speakItem;
  return {
    async replaceForArtifactKey(opportunityId: string, artifactKey: string, rows: SpeakItemFields[]): Promise<number> {
      await db
        .delete(table)
        .where(and(eq(table.userId, userId), eq(table.opportunityId, opportunityId), eq(table.artifactKey, artifactKey)));
      if (rows.length === 0) return 0;
      const values = rows.map((r) => ({ ...stripScopedKeys(r), userId }));
      const inserted = await db.insert(table).values(values).returning({ id: table.id });
      return inserted.length;
    },
    // Every item of the user with the job and sheet it came from. Ordering
    // across sheets is the read model's job; within a sheet, by position.
    async listAll(): Promise<SpeakItemRow[]> {
      const rows = await db
        .select({
          item: table,
          slug: schema.opportunity.slug,
          roleTitle: schema.opportunity.roleTitle,
          closedAt: schema.opportunity.closedAt,
          companyName: schema.company.name,
          title: schema.artifact.title,
          sheetUpdatedAt: schema.artifact.updatedAt,
        })
        .from(table)
        .innerJoin(schema.opportunity, and(eq(schema.opportunity.userId, table.userId), eq(schema.opportunity.id, table.opportunityId)))
        .innerJoin(schema.company, and(eq(schema.company.userId, table.userId), eq(schema.company.id, schema.opportunity.companyId)))
        .innerJoin(schema.artifact, and(eq(schema.artifact.userId, table.userId), eq(schema.artifact.id, table.artifactId)))
        .where(eq(table.userId, userId))
        .orderBy(asc(table.artifactKey), asc(table.position));
      return rows.map((r) => ({ ...r.item, slug: r.slug, roleTitle: r.roleTitle, closedAt: r.closedAt, companyName: r.companyName, title: r.title, sheetUpdatedAt: r.sheetUpdatedAt }));
    },
  };
}
