import { eq, or } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { countUsers } from "@/lib/auth/users";
import { features } from "@/lib/hosted/features";
import { fail, ok, type Result } from "@/lib/result";
import { logDelete } from "./log";
import type { DeletionDeps } from "./ports";
import { userHash } from "./user-hash";
import { verifyDeletion } from "./verify-deletion";

export { DELETION_MAX_ATTEMPTS } from "./ports";
export type { BillingDeletionPort, DeletionDeps, Found, StoragePort } from "./ports";
export { userHash } from "./user-hash";
export { verifyDeletion } from "./verify-deletion";

// Step 1, in one transaction: write the job and sign every device out. The only
// code that deletes a user lives in this file.
export async function requestDeletion(
  db: Db,
  userId: string,
  deps: DeletionDeps,
): Promise<Result<{ jobId: string }, "not_found" | "last_account">> {
  const [account] = await db.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.id, userId));
  if (!account) return fail("not_found", "No such account.");
  const hosted = deps.hosted ?? features().hosted;
  if (!hosted && (await countUsers(db)) <= 1) {
    return fail("last_account", "This is the only account on this instance.");
  }
  // The customer id outlives the user row, so the verifier can still ask the
  // provider whether the customer is gone once the subscription row has cascaded away.
  const [sub] = await db
    .select({ customerId: schema.subscription.customerId })
    .from(schema.subscription)
    .where(eq(schema.subscription.userId, userId));
  const jobId = await db.transaction(async (tx) => {
    const [job] = await tx
      .insert(schema.deletionJob)
      .values({ userId, userHash: userHash(userId), customerId: sub?.customerId ?? null, status: "pending", requestedAt: deps.now() })
      .returning({ id: schema.deletionJob.id });
    await tx.delete(schema.session).where(eq(schema.session.userId, userId));
    return job.id;
  });
  logDelete({ jobId, status: "pending" });
  return ok({ jobId });
}

// Steps 2 and 3. Never throws: a failure ends the job as `failed` with a code,
// and the tick retries it. `memory` carries the address when the caller has it;
// otherwise it is read from the user row while that still exists, and the
// farewell is skipped on a retry after the row is gone.
export async function runDeletion(
  db: Db,
  jobId: string,
  deps: DeletionDeps,
  memory?: { address: string },
): Promise<void> {
  let step = "start";
  try {
    const [job] = await db.select().from(schema.deletionJob).where(eq(schema.deletionJob.id, jobId));
    if (!job || job.status === "verified") return;
    const now = deps.now();
    await db
      .update(schema.deletionJob)
      .set({ status: "deleting", attempts: job.attempts + 1, lastAttemptAt: now, errorCode: null })
      .where(eq(schema.deletionJob.id, jobId));

    let address = memory?.address ?? null;
    if (job.userId) {
      if (!address) {
        const [row] = await db
          .select({ email: schema.user.email })
          .from(schema.user)
          .where(eq(schema.user.id, job.userId));
        address = row?.email ?? null;
      }

      // Billing goes first, before any data and before the user row: a failure
      // stops the run with the account intact, so a customer is never orphaned.
      step = "billing";
      if (deps.billing) {
        const [sub] = await db
          .select({ customerId: schema.subscription.customerId, subscriptionId: schema.subscription.subscriptionId })
          .from(schema.subscription)
          .where(eq(schema.subscription.userId, job.userId));
        const customerId = sub?.customerId ?? job.customerId;
        if (sub?.subscriptionId) {
          const canceled = await deps.billing.cancelNow(sub.subscriptionId);
          if (!canceled.ok) throw new DeletionStepError("billing_error");
        }
        if (customerId) {
          const gone = await deps.billing.deleteCustomer(customerId);
          if (!gone.ok) throw new DeletionStepError("billing_error");
        }
      }

      step = "storage";
      if (deps.storage) {
        await deps.storage.deletePrefix(`u/${job.userHash}/`);
        const keys = await db
          .select({ key: schema.asset.storageKey })
          .from(schema.asset)
          .where(eq(schema.asset.userId, job.userId));
        for (const { key } of keys) await deps.storage.delete(key);
      }

      step = "verification";
      // Reset tokens hold the user id as their value; address-keyed rows hold the address.
      await db
        .delete(schema.verification)
        .where(
          address
            ? or(eq(schema.verification.value, job.userId), eq(schema.verification.identifier, address))
            : eq(schema.verification.value, job.userId),
        );

      step = "user";
      await db.delete(schema.user).where(eq(schema.user.id, job.userId));
    }

    step = "farewell";
    if (address && deps.email) {
      // A farewell that fails is logged by the driver's caller and does not fail the job.
      await deps.email.send({ to: address, template: "account_deleted", data: {} }).catch(() => undefined);
    }

    step = "verify";
    await db.update(schema.deletionJob).set({ status: "verifying" }).where(eq(schema.deletionJob.id, jobId));
    await verifyDeletion(db, jobId, deps);
  } catch (error) {
    const code = error instanceof DeletionStepError ? error.code : `${step}_error`;
    try {
      await db
        .update(schema.deletionJob)
        .set({ status: "failed", errorCode: code })
        .where(eq(schema.deletionJob.id, jobId));
    } catch {
      // Nothing more to do: the tick finds the job by its stale status.
    }
    logDelete({ jobId, status: "failed", code });
  }
}

class DeletionStepError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
