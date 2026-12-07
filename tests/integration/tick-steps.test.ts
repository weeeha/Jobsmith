import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { DeletionDeps } from "@/lib/account/ports";
import * as schema from "@/lib/db/schema";
import { runTick } from "@/lib/jobs/tick";
import {
  deleteUnverifiedAccounts,
  purgeVerifiedDeletions,
  retryFailedDeletions,
  runPendingDeletions,
} from "@/lib/jobs/steps";
import { createMemoryStorage } from "@/lib/storage/memory";
import { makeTestDb } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";

const DAY = 86_400_000;
const now = new Date("2026-12-10T10:00:00Z");
const deletion: DeletionDeps = { storage: createMemoryStorage(), billing: null, email: null, now: () => now, hosted: true };
const deps = { deletion };

async function addUser(db: Awaited<ReturnType<typeof makeTestDb>>["db"], email: string, ageDays: number, verified = false) {
  const id = crypto.randomUUID();
  await db.insert(schema.user).values({
    id,
    name: email,
    email,
    emailVerified: verified,
    createdAt: new Date(now.getTime() - ageDays * DAY),
    updatedAt: new Date(now.getTime() - ageDays * DAY),
  });
  await scoped(db, id).profile.setEmailKey(email);
  return id;
}

describe("deleteUnverifiedAccounts", () => {
  it("deletes accounts unverified for 8 days, keeps 6 days and verified ones, and frees the address", async () => {
    const { db, close } = await makeTestDb();
    try {
      const old = await addUser(db, "old@example.com", 8);
      const fresh = await addUser(db, "fresh@example.com", 6);
      const verified = await addUser(db, "verified@example.com", 30, true);
      expect(await deleteUnverifiedAccounts(db, deps, now)).toBe(1);
      const remaining = (await db.select({ id: schema.user.id }).from(schema.user)).map((r) => r.id).sort();
      expect(remaining).toEqual([fresh, verified].sort());
      expect(await db.select().from(schema.profile).where(eq(schema.profile.emailKey, "old@example.com"))).toHaveLength(0);
      const [job] = await db.select().from(schema.deletionJob);
      expect(job).toMatchObject({ status: "verified", userId: null });
      expect(old).toBeTruthy();
    } finally {
      await close();
    }
  });

  // A copy that is not hosted never verifies an address, so every account there is "unverified".
  it("on a copy that is not hosted, keeps unverified accounts however old they are", async () => {
    const { db, close } = await makeTestDb();
    try {
      const owner = await addUser(db, "owner@example.com", 30);
      const second = await addUser(db, "second@example.com", 30);
      const selfHosted = { deletion: { ...deletion, hosted: false } };
      expect(await deleteUnverifiedAccounts(db, selfHosted, now)).toBe(0);
      const remaining = (await db.select({ id: schema.user.id }).from(schema.user)).map((r) => r.id).sort();
      expect(remaining).toEqual([owner, second].sort());
      expect(await db.select().from(schema.deletionJob)).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("handles at most 50 items a run", async () => {
    const { db, close } = await makeTestDb();
    try {
      for (let n = 0; n < 60; n += 1) await addUser(db, `u${n}@example.com`, 9);
      expect(await deleteUnverifiedAccounts(db, deps, now)).toBe(50);
      expect(await db.select().from(schema.user)).toHaveLength(10);
      expect(await deleteUnverifiedAccounts(db, deps, now)).toBe(10);
    } finally {
      await close();
    }
  });
});

async function jobFor(db: Awaited<ReturnType<typeof makeTestDb>>["db"], values: Partial<typeof schema.deletionJob.$inferInsert>) {
  const [job] = await db
    .insert(schema.deletionJob)
    .values({ userHash: "a".repeat(16), status: "pending", ...values })
    .returning();
  return job;
}

describe("deletion job steps", () => {
  it("runs a pending job", async () => {
    const { db, close } = await makeTestDb();
    try {
      const id = await addUser(db, "gone@example.com", 1, true);
      const job = await jobFor(db, { userId: id });
      expect(await runPendingDeletions(db, deps, now)).toBe(1);
      const [after] = await db.select().from(schema.deletionJob).where(eq(schema.deletionJob.id, job.id));
      expect(after.status).toBe("verified");
      expect(await db.select().from(schema.user)).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("retries a failed job under 5 attempts after an hour, and not before or after the cap", async () => {
    const { db, close } = await makeTestDb();
    try {
      const hourAgo = new Date(now.getTime() - 61 * 60_000);
      const recent = new Date(now.getTime() - 30 * 60_000);
      const capped = await jobFor(db, { status: "failed", attempts: 5, lastAttemptAt: hourAgo });
      const early = await jobFor(db, { status: "failed", attempts: 2, lastAttemptAt: recent });
      const due = await jobFor(db, { status: "failed", attempts: 2, lastAttemptAt: hourAgo });
      expect(await retryFailedDeletions(db, deps, now)).toBe(1);
      const status = async (id: string) => (await db.select().from(schema.deletionJob).where(eq(schema.deletionJob.id, id)))[0];
      expect((await status(due.id)).attempts).toBe(3);
      expect((await status(early.id)).attempts).toBe(2);
      expect((await status(capped.id)).attempts).toBe(5);
    } finally {
      await close();
    }
  });

  it("purges verified jobs after 30 days and keeps them at 29", async () => {
    const { db, close } = await makeTestDb();
    try {
      const old = await jobFor(db, { status: "verified", verifiedAt: new Date(now.getTime() - 31 * DAY) });
      const young = await jobFor(db, { status: "verified", verifiedAt: new Date(now.getTime() - 29 * DAY) });
      expect(await purgeVerifiedDeletions(db, deps, now)).toBe(1);
      const left = (await db.select({ id: schema.deletionJob.id }).from(schema.deletionJob)).map((r) => r.id);
      expect(left).toEqual([young.id]);
      expect(old.id).not.toBe(young.id);
    } finally {
      await close();
    }
  });

  it("handles at most 50 jobs per step", async () => {
    const { db, close } = await makeTestDb();
    try {
      for (let n = 0; n < 60; n += 1) await jobFor(db, { status: "verified", verifiedAt: new Date(now.getTime() - 40 * DAY) });
      expect(await purgeVerifiedDeletions(db, deps, now)).toBe(50);
    } finally {
      await close();
    }
  });
});

describe("runTick", () => {
  it("returns a count per step and keeps going when one step throws", async () => {
    const { db, close } = await makeTestDb();
    try {
      await addUser(db, "old@example.com", 8);
      const counts = await runTick(db, deps, now);
      expect(Object.keys(counts)).toEqual([
        "deleteUnverifiedAccounts",
        "runPendingDeletions",
        "retryFailedDeletions",
        "purgeVerifiedDeletions",
        "clearExpiredResumeDrafts",
        "settleStalledGenerations",
        "compareLedgers",
        "sendGlobalCapAlert",
        "endExpiredTrials",
        "endLapsedPlans",
        "sendTrialEnding",
        "purgeBillingEvents",
        "feedTickStep",
      ]);
      expect(counts.deleteUnverifiedAccounts).toBe(1);
      const broken = { deletion: { ...deletion, storage: { list: async () => { throw new Error("x"); }, deletePrefix: async () => 0, delete: async () => {} } } };
      await addUser(db, "old2@example.com", 9);
      const second = await runTick(db, broken, now);
      expect(second.purgeVerifiedDeletions).toBe(0);
    } finally {
      await close();
    }
  });
});
