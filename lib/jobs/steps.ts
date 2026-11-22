import { and, eq, inArray, isNotNull, isNull, lt, or } from "drizzle-orm";
import { DELETION_MAX_ATTEMPTS } from "@/lib/account/ports";
import { requestDeletion, runDeletion } from "@/lib/account/delete";
import type { DeletionDeps } from "@/lib/account/ports";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { DRAFT_TTL_MS } from "@/lib/onboarding/draft";

export type TickDeps = { deletion: DeletionDeps };

export const UNVERIFIED_DAYS = 7;
export const RETRY_GAP_MS = 60 * 60 * 1000;
export const VERIFIED_JOB_DAYS = 30;
export const STEP_LIMIT = 50;

const DAY_MS = 86_400_000;

// Accounts that never verified their address are deleted after 7 days, through
// the same two steps as any deletion, so the address frees. No farewell mail:
// the address was never proven to belong to the person who typed it.
export async function deleteUnverifiedAccounts(
  db: Db,
  deps: TickDeps,
  now: Date,
  limit = STEP_LIMIT,
): Promise<number> {
  const cutoff = new Date(now.getTime() - UNVERIFIED_DAYS * DAY_MS);
  const stale = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(and(eq(schema.user.emailVerified, false), lt(schema.user.createdAt, cutoff)))
    .limit(limit);
  const quiet: DeletionDeps = { ...deps.deletion, email: null, hosted: true };
  let handled = 0;
  for (const { id } of stale) {
    const requested = await requestDeletion(db, id, quiet);
    if (!requested.ok) continue;
    await runDeletion(db, requested.data.jobId, quiet);
    handled += 1;
  }
  return handled;
}

export async function runPendingDeletions(
  db: Db,
  deps: TickDeps,
  now: Date,
  limit = STEP_LIMIT,
): Promise<number> {
  void now;
  const jobs = await db
    .select({ id: schema.deletionJob.id })
    .from(schema.deletionJob)
    .where(eq(schema.deletionJob.status, "pending"))
    .orderBy(schema.deletionJob.requestedAt)
    .limit(limit);
  for (const { id } of jobs) await runDeletion(db, id, deps.deletion);
  return jobs.length;
}

// A failed job, or one stuck mid-run (the process died), is tried again up to 5
// times with an hour between attempts. After that it stays failed for admin.
export async function retryFailedDeletions(
  db: Db,
  deps: TickDeps,
  now: Date,
  limit = STEP_LIMIT,
): Promise<number> {
  const gap = new Date(now.getTime() - RETRY_GAP_MS);
  const jobs = await db
    .select({ id: schema.deletionJob.id })
    .from(schema.deletionJob)
    .where(
      and(
        inArray(schema.deletionJob.status, ["failed", "deleting", "verifying"]),
        lt(schema.deletionJob.attempts, DELETION_MAX_ATTEMPTS),
        or(isNull(schema.deletionJob.lastAttemptAt), lt(schema.deletionJob.lastAttemptAt, gap)),
      ),
    )
    .orderBy(schema.deletionJob.requestedAt)
    .limit(limit);
  for (const { id } of jobs) await runDeletion(db, id, deps.deletion);
  return jobs.length;
}

// A verified job holds no user id; it is kept 30 days for support, then goes.
export async function purgeVerifiedDeletions(
  db: Db,
  deps: TickDeps,
  now: Date,
  limit = STEP_LIMIT,
): Promise<number> {
  void deps;
  const cutoff = new Date(now.getTime() - VERIFIED_JOB_DAYS * DAY_MS);
  const old = await db
    .select({ id: schema.deletionJob.id })
    .from(schema.deletionJob)
    .where(and(eq(schema.deletionJob.status, "verified"), lt(schema.deletionJob.verifiedAt, cutoff)))
    .limit(limit);
  if (old.length === 0) return 0;
  await db.delete(schema.deletionJob).where(
    inArray(
      schema.deletionJob.id,
      old.map((row) => row.id),
    ),
  );
  return old.length;
}

// A resume draft sits in generation.output for a day. getDraft already refuses
// an older one; this clears the text itself for accounts that never come back.
export async function clearExpiredResumeDrafts(
  db: Db,
  deps: TickDeps,
  now: Date,
): Promise<number> {
  void deps;
  const rows = await db
    .update(schema.generation)
    .set({ output: null })
    .where(
      and(
        eq(schema.generation.task, "extract_resume"),
        isNotNull(schema.generation.output),
        lt(schema.generation.startedAt, new Date(now.getTime() - DRAFT_TTL_MS)),
      ),
    )
    .returning({ id: schema.generation.id });
  return rows.length;
}
