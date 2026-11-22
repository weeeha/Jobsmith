import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { takeToken } from "@/lib/auth/rate-key";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { DELETE_LINK_SECONDS } from "@/lib/email/driver";
import { fail, ok, type Result } from "@/lib/result";

export const DELETE_REQUESTS_PER_DAY = 3;
export { DELETE_PHRASE } from "./phrase";

const DAY_MS = 86_400_000;

// Only the hash of a token is stored, under an identifier of its own kind, so a
// database read cannot be turned into a working link.
function identifierFor(token: string): string {
  return `delete-account:${createHash("sha256").update(token).digest("hex")}`;
}

export async function issueDeleteToken(
  db: Db,
  userId: string,
  now: Date,
): Promise<Result<{ token: string }, "rate_limited">> {
  const allowed = await takeToken(db, {
    key: `delete:${userId}:day`,
    max: DELETE_REQUESTS_PER_DAY,
    windowMs: DAY_MS,
    now,
  });
  if (!allowed) return fail("rate_limited", "That is enough confirmation emails for today. Try again tomorrow.");
  const token = randomBytes(24).toString("base64url");
  await db.insert(schema.verification).values({
    id: crypto.randomUUID(),
    identifier: identifierFor(token),
    value: userId,
    expiresAt: new Date(now.getTime() + DELETE_LINK_SECONDS * 1000),
  });
  return ok({ token });
}

// True once, for the user the token was issued to and before it expires.
export async function consumeDeleteToken(db: Db, userId: string, token: string, now: Date): Promise<boolean> {
  const removed = await db
    .delete(schema.verification)
    .where(
      and(
        eq(schema.verification.identifier, identifierFor(token)),
        eq(schema.verification.value, userId),
        gt(schema.verification.expiresAt, now),
      ),
    )
    .returning({ id: schema.verification.id });
  return removed.length > 0;
}
