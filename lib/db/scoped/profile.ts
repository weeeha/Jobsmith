import { eq } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type ProfileRow = typeof schema.profile.$inferSelect;
export type ProfileFields = Omit<
  typeof schema.profile.$inferInsert,
  "userId" | "createdAt" | "updatedAt" | "packId" | "packVersion"
>;

export function profileQueries(db: Db, userId: string) {
  return {
    async get(): Promise<ProfileRow | null> {
      const [row] = await db.select().from(schema.profile).where(eq(schema.profile.userId, userId));
      return row ?? null;
    },
    async upsert(values: Partial<ProfileFields>): Promise<ProfileRow> {
      // The pack columns have one writer, setPack; a smuggled key is dropped here.
      const fields = stripScopedKeys(values) as Record<string, unknown>;
      delete fields.packId;
      delete fields.packVersion;
      const [row] = await db
        .insert(schema.profile)
        .values({ ...fields, userId })
        .onConflictDoUpdate({
          target: schema.profile.userId,
          set: { ...fields, updatedAt: new Date() },
        })
        .returning();
      return row;
    },
    // The single writer of the pack columns; choosePack is its only caller.
    async setPack(packId: string, packVersion: number): Promise<ProfileRow> {
      const [row] = await db
        .insert(schema.profile)
        .values({ userId, packId, packVersion })
        .onConflictDoUpdate({
          target: schema.profile.userId,
          set: { packId, packVersion, updatedAt: new Date() },
        })
        .returning();
      return row;
    },
  };
}
