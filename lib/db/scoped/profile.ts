import { eq, isNull, or, ne, sql } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import type { MeDoc } from "@/lib/me/doc";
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

function rowsOf(result: unknown): unknown[] {
  if (Array.isArray(result)) return result;
  const rows = (result as { rows?: unknown[] }).rows;
  return rows ?? [];
}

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
    // Writes only the given keys of the Me document in one statement, so two sections saved
    // from stale reads do not undo each other. Inserts the row when missing.
    async setMeKeys(values: Partial<Omit<MeDoc, "version">>): Promise<void> {
      const json = JSON.stringify({ ...values, version: 1 });
      await db.execute(sql`
        INSERT INTO profile (user_id, me) VALUES (${userId}, ${json}::jsonb)
        ON CONFLICT (user_id) DO UPDATE
        SET me = coalesce(profile.me, '{}'::jsonb) || ${json}::jsonb, updated_at = now()`);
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
    // The one writer of the daily feed-scoring count (spec 5.5): a single statement, so two
    // callers one below the cap cannot both win. `day` is the profile time zone's day.
    async reserveFeedScore(input: { day: string; cap: number }): Promise<boolean> {
      const result = await db.execute(sql`
        UPDATE profile
        SET feed_score_day = ${input.day}::date,
            feed_score_count = CASE WHEN feed_score_day = ${input.day}::date THEN feed_score_count + 1 ELSE 1 END
        WHERE user_id = ${userId} AND ${input.cap}::int > 0
          AND (feed_score_day IS DISTINCT FROM ${input.day}::date OR feed_score_count < ${input.cap}::int)
        RETURNING feed_score_count`);
      return rowsOf(result).length > 0;
    },
    // Takes back one reservation when the Meter refuses or the call never starts.
    async releaseFeedScore(day: string): Promise<void> {
      await db.execute(sql`
        UPDATE profile SET feed_score_count = feed_score_count - 1
        WHERE user_id = ${userId} AND feed_score_day = ${day}::date AND feed_score_count > 0`);
    },
    async feedScoreUsage(): Promise<{ day: string | null; count: number }> {
      const [row] = await db
        .select({ day: schema.profile.feedScoreDay, count: schema.profile.feedScoreCount })
        .from(schema.profile)
        .where(eq(schema.profile.userId, userId));
      return { day: row?.day ?? null, count: row?.count ?? 0 };
    },
    // The account's own address (the one row of `user` that is the caller's), for the email digest.
    async accountEmail(): Promise<string | null> {
      const [row] = await db.select({ email: schema.user.email }).from(schema.user).where(eq(schema.user.id, userId));
      return row?.email ?? null;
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
