import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { fail, ok, type Result } from "@/lib/result";
import { normalizeAddress } from "./address";
import { takeToken } from "./rate-key";

export const RESEND_WINDOW_MS = 60_000;
export const RESEND_PER_DAY = 5;
const DAY_MS = 86_400_000;

export type ResendError = "rate_limited" | "email_failed";

// A signed-out visitor types the address again; the answer is the same text for
// every address. The limits are per account, and an address with no account
// gets its own counters under a hash of the address, so the answer cannot tell
// the two apart.
export async function resendVerification(
  db: Db,
  input: { email: string },
  deps: { sendVerification(email: string): Promise<void>; now: () => Date },
): Promise<Result<{ answer: "check_email" }, ResendError>> {
  const email = input.email.trim();
  const now = deps.now();
  const [account] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email.toLowerCase()))
    .limit(1);
  const subject = account
    ? account.id
    : `addr:${createHash("sha256").update(normalizeAddress(email)).digest("hex").slice(0, 16)}`;

  const spacing = await takeToken(db, { key: `verify:${subject}:60s`, max: 1, windowMs: RESEND_WINDOW_MS, now });
  if (!spacing) return fail("rate_limited", "Wait a minute before asking for another email.");
  const daily = await takeToken(db, { key: `verify:${subject}:day`, max: RESEND_PER_DAY, windowMs: DAY_MS, now });
  if (!daily) return fail("rate_limited", "That is enough emails for today. Try again tomorrow.");

  try {
    await deps.sendVerification(email);
  } catch {
    return fail("email_failed", "We could not send the email. Try again in a minute.");
  }
  return ok({ answer: "check_email" });
}
