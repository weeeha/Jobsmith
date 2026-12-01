import { eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { fail, ok, type Result } from "@/lib/result";
import { isDisposableDomain, loadDisposableDomains, normalizeAddress } from "./address";
import { checkInviteCode } from "./invite";

export { INVITE_HEADER } from "./invite";

export type HostedSignUpError = "invite_required" | "invite_wrong" | "disposable_domain" | "address_taken";

// The hosted sign-up rules, in the spec's order: invite code, disposable
// domain, one live account per address. The first account of an instance
// skips all three (it stays behind the setup token).
export async function checkHostedSignUp(
  db: Db,
  input: {
    email: string;
    inviteProvided: string | undefined;
    inviteConfigured: string | null;
    list?: ReadonlySet<string>;
  },
): Promise<Result<{ emailKey: string }, HostedSignUpError>> {
  const invite = checkInviteCode({ configured: input.inviteConfigured, provided: input.inviteProvided });
  if (invite === "missing") return fail("invite_required", "An invite code is required.");
  if (invite === "wrong") return fail("invite_wrong", "That invite code is not right.");

  if (isDisposableDomain(input.email, input.list ?? loadDisposableDomains())) {
    return fail("disposable_domain", "Use an address that is not a disposable mailbox.");
  }

  const emailKey = normalizeAddress(input.email);
  const [taken] = await db
    .select({ userId: schema.profile.userId })
    .from(schema.profile)
    .where(eq(schema.profile.emailKey, emailKey))
    .limit(1);
  if (taken) return fail("address_taken", "This address already has an account.");
  return ok({ emailKey });
}
