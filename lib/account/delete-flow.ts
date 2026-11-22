import type { Db } from "@/lib/db/client";
import type { EmailDriver } from "@/lib/email/driver";
import { fail, ok, type Result } from "@/lib/result";
import { consumeDeleteToken, issueDeleteToken } from "./confirm";
import { DELETE_PHRASE } from "./phrase";
import { requestDeletion, runDeletion } from "./delete";
import type { DeletionDeps } from "./ports";

export const WRONG_PASSWORD_MESSAGE = "That password is not right.";
export const EMAIL_FAILED_MESSAGE = "We could not send the email. Try again in a minute.";

export type StartDeleteDeps = {
  // true when the password is the signed-in user's own.
  verifyPassword(password: string): Promise<boolean>;
  email: EmailDriver | null;
  // The link in the mail: APP_URL plus the token.
  link(token: string): string;
  now: () => Date;
};

// Step 1 of 5.10: the password, then either a mailed link or, with no email
// driver, the typed phrase. A wrong password sends nothing.
export async function startDelete(
  db: Db,
  input: { userId: string; email: string; password: string },
  deps: StartDeleteDeps,
): Promise<Result<{ needsTyping: boolean }, "wrong_password" | "rate_limited" | "email_failed">> {
  if (!(await deps.verifyPassword(input.password))) return fail("wrong_password", WRONG_PASSWORD_MESSAGE);
  if (!deps.email) return ok({ needsTyping: true });
  const issued = await issueDeleteToken(db, input.userId, deps.now());
  if (!issued.ok) return fail("rate_limited", issued.message);
  const sent = await deps.email.send({
    to: input.email,
    template: "delete_confirm",
    data: { url: deps.link(issued.data.token) },
  });
  if (!sent.ok) return fail("email_failed", EMAIL_FAILED_MESSAGE);
  return ok({ needsTyping: false });
}

export type ConfirmDeleteDeps = {
  deletion: DeletionDeps;
  // Runs the work after the response (Next's after()).
  schedule(task: () => Promise<void>): void;
};

// Step 2 of 5.10. With an email driver only a valid token confirms; the typed
// phrase is for a copy with no email, so it cannot be used to skip the mail.
export async function confirmDelete(
  db: Db,
  input: { userId: string; address: string; token?: string; typed?: string },
  deps: ConfirmDeleteDeps,
): Promise<Result<{ jobId: string }, "invalid" | "last_account" | "not_found">> {
  const emailOn = deps.deletion.email !== null;
  const confirmed = emailOn
    ? Boolean(input.token) && (await consumeDeleteToken(db, input.userId, input.token ?? "", deps.deletion.now()))
    : input.typed === DELETE_PHRASE;
  if (!confirmed) return fail("invalid", emailOn ? "This link has expired. Ask for a new one." : `Type "${DELETE_PHRASE}" to confirm.`);
  const requested = await requestDeletion(db, input.userId, deps.deletion);
  if (!requested.ok) return fail(requested.code, requested.message);
  const jobId = requested.data.jobId;
  deps.schedule(() => runDeletion(db, jobId, deps.deletion, { address: input.address }));
  return ok({ jobId });
}
