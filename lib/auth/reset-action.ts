import type { Db } from "@/lib/db/client";
import { fail, ok, type Result } from "@/lib/result";
import { normalizeAddress } from "./address";
import { MIN_PASSWORD_LENGTH } from "./policy";
import { takeToken } from "./rate-key";

export const RESET_ANSWER = "If an account exists, a link is on its way";
export const RESET_PER_HOUR = 3;
export const EXPIRED_LINK_MESSAGE = "This link has expired. Ask for a new one.";

const HOUR_MS = 3_600_000;

export type RequestResetDeps = {
  // auth.api.requestPasswordReset: sends the mail only when the account exists.
  requestPasswordReset(email: string): Promise<void>;
  clientAddress: string | null;
  now: () => Date;
};

// The same answer for a known, an unknown and a limited address. A limit that
// trips is silent: it sends nothing and still says the same thing, so a caller
// cannot learn who has an account by counting answers.
export async function requestReset(
  db: Db,
  input: { email: string },
  deps: RequestResetDeps,
): Promise<{ answer: string }> {
  const email = input.email.trim();
  if (!email.includes("@")) return { answer: RESET_ANSWER };
  const now = deps.now();
  const perAddress = await takeToken(db, {
    key: `reset:addr:${normalizeAddress(email)}`,
    max: RESET_PER_HOUR,
    windowMs: HOUR_MS,
    now,
  });
  const perClient = await takeToken(db, {
    key: `reset:ip:${deps.clientAddress ?? "none"}`,
    max: RESET_PER_HOUR,
    windowMs: HOUR_MS,
    now,
  });
  if (perAddress && perClient) {
    try {
      await deps.requestPasswordReset(email);
    } catch {
      // Swallowed: a failure here would show that the address has an account.
    }
  }
  return { answer: RESET_ANSWER };
}

export async function resetPasswordWithToken(
  input: { token: string; password: string },
  deps: { resetPassword(token: string, newPassword: string): Promise<void> },
): Promise<Result<{ done: true }, "invalid" | "expired">> {
  if (input.password.length < MIN_PASSWORD_LENGTH) {
    return fail("invalid", `Use at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  if (!input.token) return fail("expired", EXPIRED_LINK_MESSAGE);
  try {
    await deps.resetPassword(input.token, input.password);
  } catch {
    return fail("expired", EXPIRED_LINK_MESSAGE);
  }
  return ok({ done: true });
}
