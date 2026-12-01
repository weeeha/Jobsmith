import crypto from "node:crypto";

export type InviteCheck = "ok" | "not-required" | "missing" | "wrong";

export const INVITE_HEADER = "x-invite-code";

// The shared sign-up code of an invite-only beta. Both sides are hashed to a
// fixed length first, because timingSafeEqual throws on unequal lengths and
// that would leak the configured code's length (the setup token's pattern).
export function checkInviteCode({
  configured,
  provided,
}: {
  configured: string | null | undefined;
  provided: string | undefined;
}): InviteCheck {
  if (!configured) return "not-required";
  if (!provided) return "missing";
  const expected = crypto.createHash("sha256").update(configured).digest();
  const actual = crypto.createHash("sha256").update(provided).digest();
  return crypto.timingSafeEqual(expected, actual) ? "ok" : "wrong";
}
