import { eq, isNull, or, ne } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type ProfileRow = typeof schema.profile.$inferSelect;
export type ProfileFields = Omit<
  typeof schema.profile.$inferInsert,
  | "userId"
  | "createdAt"
  | "updatedAt"
  | "packId"
  | "packVersion"
  | "emailKey"
  | "termsVersion"
  | "termsAcceptedAt"
  | "lastSeenOn"
  | "feedScoreDay"
  | "feedScoreCount"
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
      // Hosted columns have their own writers below.
      delete fields.emailKey;
      delete fields.termsVersion;
      delete fields.termsAcceptedAt;
      delete fields.lastSeenOn;
      // The feed score reservation row has one writer (lib/feed/score.ts, Milestone 17).
      delete fields.feedScoreDay;
      delete fields.feedScoreCount;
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
    // Hosted sign-up: the one writer of email_key. A second account holding the
    // same key throws a unique violation, which the caller treats as a lost race.
    async setEmailKey(emailKey: string): Promise<ProfileRow> {
      const [row] = await db
        .insert(schema.profile)
        .values({ userId, emailKey })
        .onConflictDoUpdate({
          target: schema.profile.userId,
          set: { emailKey, updatedAt: new Date() },
        })
        .returning();
      return row;
    },
    // Hosted terms gate: records which version of the terms this account accepted.
    async acceptTerms(version: string, now: Date): Promise<ProfileRow | null> {
      const [row] = await db
        .insert(schema.profile)
        .values({ userId, termsVersion: version, termsAcceptedAt: now })
        .onConflictDoUpdate({
          target: schema.profile.userId,
          set: { termsVersion: version, termsAcceptedAt: now, updatedAt: now },
        })
        .returning();
      return row ?? null;
    },
    // Writes only when the day changed, so a busy account costs one write a day.
    async touchLastSeen(day: string): Promise<boolean> {
      const rows = await db
        .insert(schema.profile)
        .values({ userId, lastSeenOn: day })
        .onConflictDoUpdate({
          target: schema.profile.userId,
          set: { lastSeenOn: day },
          setWhere: or(isNull(schema.profile.lastSeenOn), ne(schema.profile.lastSeenOn, day)),
        })
        .returning({ userId: schema.profile.userId });
      return rows.length > 0;
    },
  };
}
