import { eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import type { EmailDriver } from "@/lib/email/driver";
import { fail, ok, type Result } from "@/lib/result";
import { normalizeAddress } from "./address";
import { takeToken } from "./rate-key";
import { MIN_PASSWORD_LENGTH, signUpRateLimitRule } from "./policy";

export type SignUpInput = {
  name: string;
  email: string;
  password: string;
  invite: string | undefined;
  acceptTerms: boolean;
};

export type SignUpError = "terms_required" | "invalid" | "email_failed" | "rate_limited";

export type SignUpDeps = {
  // auth.api.signUpEmail, with the invite code carried as the x-invite-code header.
  signUp(body: { name: string; email: string; password: string }, invite: string | undefined): Promise<unknown>;
  email: EmailDriver | null;
  links: { signInUrl: string; resetUrl: string };
  // The caller's address as the limiter's own resolver sees it, or null.
  clientAddress: string | null;
  now: () => Date;
  // Writes the accepted terms for the new account once it exists.
  acceptTerms?: (email: string) => Promise<void>;
};

export const EMAIL_FAILED_MESSAGE = "We could not send the email. Try again in a minute.";

type StatusError = { statusCode?: number; body?: { message?: string } };

// A refused sign-up (invite, disposable domain, closed gate) carries a 4xx and
// a message written for the user; anything else is taken as a mail failure,
// because the only later step that throws is the verification send.
function describeFailure(error: unknown): { code: "invalid"; message: string } | { code: "email_failed" } {
  const status = (error as StatusError | null)?.statusCode;
  if (typeof status === "number" && status >= 400 && status < 500) {
    const message = (error as StatusError).body?.message;
    return { code: "invalid", message: message ?? "That sign-up was not accepted." };
  }
  return { code: "email_failed" };
}

// The answer for a new and a known address is the same body, so the form never
// says who has an account.
export async function signUpWithEmail(
  db: Db,
  input: SignUpInput,
  deps: SignUpDeps,
): Promise<Result<{ answer: "check_email" }, SignUpError>> {
  if (!input.acceptTerms) return fail("terms_required", "Accept the terms to create an account.");
  const name = input.name.trim();
  const email = input.email.trim();
  if (!name) return fail("invalid", "Enter your name.");
  if (!email.includes("@")) return fail("invalid", "Enter a valid email address.");
  if (input.password.length < MIN_PASSWORD_LENGTH) {
    return fail("invalid", `Use at least ${MIN_PASSWORD_LENGTH} characters.`);
  }

  const rule = signUpRateLimitRule(deps.clientAddress !== null);
  const allowed = await takeToken(db, {
    key: `signup:ip:${deps.clientAddress ?? "none"}`,
    max: rule.max,
    windowMs: rule.window * 1000,
    now: deps.now(),
  });
  if (!allowed) return fail("rate_limited", "Too many sign-ups from here. Try again later.");

  const [taken] = await db
    .select({ userId: schema.profile.userId })
    .from(schema.profile)
    .where(eq(schema.profile.emailKey, normalizeAddress(email)))
    .limit(1);
  if (taken) {
    const sent = deps.email
      ? await deps.email.send({ to: email, template: "signup_existing", data: deps.links })
      : null;
    if (!sent?.ok) return fail("email_failed", EMAIL_FAILED_MESSAGE);
    return ok({ answer: "check_email" });
  }

  try {
    await deps.signUp({ name, email, password: input.password }, input.invite?.trim() || undefined);
  } catch (error) {
    const failure = describeFailure(error);
    if (failure.code === "invalid") return fail("invalid", failure.message);
    return fail("email_failed", EMAIL_FAILED_MESSAGE);
  }
  await deps.acceptTerms?.(email);
  return ok({ answer: "check_email" });
}
