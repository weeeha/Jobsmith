import { scoped } from "@/lib/db/scoped";
import type { WebhookDeps } from "./webhook";
import type { Db } from "@/lib/db/client";
import { takeToken } from "@/lib/auth/rate-key";
import { addressOf } from "@/lib/jobs/cross-user";
import type { EmailDriver } from "@/lib/email/driver";
import { appLink } from "@/lib/email/links";

const DAY_MS = 86_400_000;

// "14 Nov", in UTC: the same day for every reader of the mail.
export function mailDate(date: Date): string {
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

/**
 * Tells the account its payment failed and when the grace ends. Called only after
 * the webhook's transaction committed, never inside it. At most one mail a day
 * per account, however often the provider retries the charge. Never throws; the
 * log line carries no address.
 */
export async function sendPaymentFailed(
  deps: { db: Db; email: EmailDriver | null; now: () => Date },
  userId: string,
  graceEndsAt: Date,
): Promise<boolean> {
  try {
    if (!deps.email) return false;
    const now = deps.now();
    if (!(await takeToken(deps.db, { key: `payment-failed:${userId}`, max: 1, windowMs: DAY_MS, now }))) return false;
    const to = await addressOf(deps.db, userId);
    if (!to) return false;
    const result = await deps.email.send({
      to,
      template: "payment_failed",
      data: { portalUrl: appLink("/settings/plan"), graceEndsOn: mailDate(graceEndsAt) },
    });
    return result.ok;
  } catch {
    console.warn("[billing] payment_failed_mail_error");
    return false;
  }
}

/**
 * The webhook's after-commit hook: a failed payment on a paid account that is
 * now past_due mails the grace date. The subscription row is read after the
 * commit, so the mail never describes a state that was rolled back.
 */
export function paymentFailedAfterCommit(deps: {
  db: Db;
  email: EmailDriver | null;
  now: () => Date;
}): NonNullable<WebhookDeps["afterCommit"]> {
  return async ({ event, result }) => {
    if (event.type !== "invoice_failed" || result.outcome !== "applied" || !result.userId) return;
    const sub = await scoped(deps.db, result.userId).subscription.get();
    if (sub?.status !== "past_due" || !sub.graceEndsAt) return;
    await sendPaymentFailed(deps, result.userId, sub.graceEndsAt);
  };
}
