import { and, asc, eq, isNull, inArray } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type DebriefRow = typeof schema.debrief.$inferSelect;
export type DebriefFields = Omit<typeof schema.debrief.$inferInsert, "id" | "userId" | "createdAt" | "updatedAt">;

export function debriefQueries(db: Db, userId: string) {
  const table = schema.debrief;
  const ownedDocument = (opportunityId: string, artifactKey: string) =>
    and(eq(table.userId, userId), eq(table.opportunityId, opportunityId), eq(table.artifactKey, artifactKey));

  return {
    async getById(id: string): Promise<DebriefRow | null> {
      const [row] = await db.select().from(table).where(and(eq(table.userId, userId), eq(table.id, id)));
      return row ?? null;
    },
    async findByArtifactId(artifactId: string): Promise<DebriefRow | null> {
      const [row] = await db.select().from(table).where(and(eq(table.userId, userId), eq(table.artifactId, artifactId)));
      return row ?? null;
    },
    // A row still waiting for its transcript: no artifact yet, audio on the way.
    async findOpenForUpload(opportunityId: string, artifactKey: string): Promise<DebriefRow | null> {
      const [row] = await db
        .select()
        .from(table)
        .where(
          and(
            ownedDocument(opportunityId, artifactKey),
            isNull(table.artifactId),
            inArray(table.status, ["uploading", "transcribing"]),
          ),
        )
        .orderBy(asc(table.createdAt))
        .limit(1);
      return row ?? null;
    },
    async listForOpportunity(opportunityId: string): Promise<DebriefRow[]> {
      return db
        .select()
        .from(table)
        .where(and(eq(table.userId, userId), eq(table.opportunityId, opportunityId)))
        .orderBy(asc(table.createdAt), asc(table.id));
    },
    // Oldest first, so the last row is the newest version of the document.
    async listForDocument(opportunityId: string, artifactKey: string): Promise<DebriefRow[]> {
      return db
        .select()
        .from(table)
        .where(ownedDocument(opportunityId, artifactKey))
        .orderBy(asc(table.createdAt), asc(table.id));
    },
    // Serializes two saves of one document inside a transaction.
    async lockForDocument(opportunityId: string, artifactKey: string): Promise<DebriefRow[]> {
      return db
        .select()
        .from(table)
        .where(ownedDocument(opportunityId, artifactKey))
        .orderBy(asc(table.createdAt), asc(table.id))
        .for("update");
    },
    async insert(values: DebriefFields): Promise<DebriefRow> {
      const [row] = await db
        .insert(table)
        .values({ ...stripScopedKeys(values), userId })
        .returning();
      return row;
    },
    async update(id: string, values: Partial<DebriefFields>): Promise<DebriefRow | null> {
      const [row] = await db
        .update(table)
        .set({ ...stripScopedKeys(values), updatedAt: new Date() })
        .where(and(eq(table.id, id), eq(table.userId, userId)))
        .returning();
      return row ?? null;
    },
    async remove(id: string): Promise<boolean> {
      const rows = await db
        .delete(table)
        .where(and(eq(table.id, id), eq(table.userId, userId)))
        .returning({ id: table.id });
      return rows.length > 0;
    },
    async listAll(): Promise<DebriefRow[]> {
      return db.select().from(table).where(eq(table.userId, userId)).orderBy(asc(table.createdAt), asc(table.id));
    },
  };
}
