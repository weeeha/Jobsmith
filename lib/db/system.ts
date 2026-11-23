// The only cross-user reads Feed makes, and only ids (spec principle 21): everything
// after them goes through `scoped(db, userId)`. Nothing here selects a text column.
import { and, eq, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import type { Db } from "./client";
import * as schema from "./schema";

const DEFAULT_PER_USER = 20;

// The (user, source) pairs whose scan is due: enabled, not snoozed, not unsupported, due by
// `next_scan_at` and not leased. Oldest first, interleaved by user (the nth source of every user
// before the n+1th of any), at most `perUser` per user and `limit` in all.
export async function dueSources(
  db: Db,
  now: Date,
  limit: number,
  opts: { userId?: string; perUser?: number } = {},
): Promise<{ userId: string; sourceId: string }[]> {
  const t = schema.feedSource;
  const conditions = [
    eq(t.enabled, true),
    or(isNull(t.snoozedUntil), lt(t.snoozedUntil, now)),
    ne(t.health, "unsupported"),
    lte(t.nextScanAt, now),
    or(isNull(t.leaseUntil), lt(t.leaseUntil, now)),
    ...(opts.userId ? [eq(t.userId, opts.userId)] : []),
  ];
  const ranked = db
    .select({
      userId: t.userId,
      id: t.id,
      nextScanAt: t.nextScanAt,
      rn: sql<number>`row_number() over (partition by ${t.userId} order by ${t.nextScanAt}, ${t.id})`.as("rn"),
    })
    .from(t)
    .where(and(...conditions))
    .as("ranked");
  const rows = await db
    .select({ userId: ranked.userId, sourceId: ranked.id })
    .from(ranked)
    .where(lte(ranked.rn, opts.perUser ?? DEFAULT_PER_USER))
    .orderBy(ranked.rn, ranked.nextScanAt, ranked.id)
    .limit(limit);
  return rows;
}

// The (user, channel) pairs whose digest is due: next_digest_at has passed. Ids only.
export async function dueDigests(db: Db, now: Date): Promise<{ userId: string; channel: "telegram" | "email" | "fake" }[]> {
  const t = schema.notifyChannel;
  return db
    .select({ userId: t.userId, channel: t.channel })
    .from(t)
    .where(lte(t.nextDigestAt, now))
    .orderBy(t.nextDigestAt, t.userId, t.channel);
}

// Telegram linking: the bot learns a user from a one-time code or a chat id, never from the text of
// a message. Both answer ids only.
export async function linkByCodeHash(db: Db, codeHash: string, now: Date): Promise<{ userId: string } | null> {
  const t = schema.telegramLink;
  const [row] = await db
    .select({ userId: t.userId })
    .from(t)
    .where(and(eq(t.codeHash, codeHash), sql`${t.codeExpiresAt} > ${now}`))
    .limit(1);
  return row ?? null;
}

export async function linkByChatId(db: Db, chatId: string): Promise<{ userId: string } | null> {
  const t = schema.telegramLink;
  const [row] = await db.select({ userId: t.userId }).from(t).where(eq(t.chatId, chatId)).limit(1);
  return row ?? null;
}
