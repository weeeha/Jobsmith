import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { requestDeletion, runDeletion } from "@/lib/account/delete";
import { tablesWithUserId } from "@/lib/account/verify-deletion";
import type { DeletionDeps } from "@/lib/account/ports";
import * as schema from "@/lib/db/schema";
import { createFakeEmailDriver } from "@/lib/email/fake";
import { createMemoryStorage } from "@/lib/storage/memory";
import { createTestUser, makeTestDb } from "../helpers/db";
import { seedAccount } from "../helpers/account";
import { readOutbox } from "../helpers/outbox";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "delete-outbox-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const now = () => new Date("2026-12-01T10:00:00Z");

describe("requestDeletion", () => {
  it("writes the job and signs every device out", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { user, storage } = await seedAccount(db, "riley@example.com");
      const deps: DeletionDeps = { storage, billing: null, email: null, now, hosted: true };
      const result = await requestDeletion(db, user.id, deps);
      expect(result.ok).toBe(true);
      expect(await db.select().from(schema.session).where(eq(schema.session.userId, user.id))).toHaveLength(0);
      const [job] = await db.select().from(schema.deletionJob);
      expect(job).toMatchObject({ userId: user.id, status: "pending", attempts: 0 });
      expect(job.userHash).toMatch(/^[0-9a-f]{16}$/);
      // The user is still there: the work is step 2.
      expect(await db.select().from(schema.user).where(eq(schema.user.id, user.id))).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("refuses the last account of a self-hosted instance, not of a hosted one", async () => {
    const { db, close } = await makeTestDb();
    try {
      const only = await createTestUser(db, "only@example.com");
      const base = { storage: null, billing: null, email: null, now };
      const selfHosted = await requestDeletion(db, only.id, { ...base, hosted: false });
      expect(selfHosted).toMatchObject({ ok: false, code: "last_account" });
      expect(await db.select().from(schema.deletionJob)).toHaveLength(0);
      expect((await requestDeletion(db, only.id, { ...base, hosted: true })).ok).toBe(true);
      await createTestUser(db, "second@example.com");
      expect((await requestDeletion(db, only.id, { ...base, hosted: false })).ok).toBe(true);
      expect(await requestDeletion(db, "no-such-user", { ...base, hosted: true })).toMatchObject({ code: "not_found" });
    } finally {
      await close();
    }
  });
});

describe("runDeletion", () => {
  it("removes every owned row, the objects, the tokens, mails the farewell and verifies", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { user, ids, storage, objects, prefix } = await seedAccount(db, "riley@example.com");
      const other = await seedAccount(db, "other@example.com");
      // An object an asset row names but the prefix does not hold.
      await storage.put(`u/${"f".repeat(16)}/tts/${"9".repeat(32)}.mp3`, new Uint8Array([9]), "audio/mpeg");
      const [asset] = await db.select().from(schema.asset).where(eq(schema.asset.id, ids.assetId));
      await db.update(schema.asset).set({ storageKey: `u/${"f".repeat(16)}/tts/${"9".repeat(32)}.mp3` }).where(eq(schema.asset.id, asset.id));

      const deps: DeletionDeps = {
        storage,
        billing: null,
        email: createFakeEmailDriver({ dir }),
        now,
        hosted: true,
      };
      const requested = await requestDeletion(db, user.id, deps);
      if (!requested.ok) throw new Error("request failed");
      await runDeletion(db, requested.data.jobId, deps, { address: "riley@example.com" });

      const tables = await tablesWithUserId(db);
      expect(tables.length).toBeGreaterThan(10);
      for (const table of tables) {
        const result = await db.execute(sql`select count(*)::int as n from ${sql.identifier(table)} where user_id = ${user.id}`);
        expect((result as unknown as { rows: { n: number }[] }).rows[0].n, table).toBe(0);
      }
      expect(await db.select().from(schema.user).where(eq(schema.user.id, user.id))).toHaveLength(0);
      expect(await storage.list(prefix)).toEqual([]);
      expect([...objects.keys()].every((key) => !key.startsWith(prefix))).toBe(true);
      expect(await storage.list(`u/${"f".repeat(16)}/`)).toEqual([]);
      expect(await db.select().from(schema.verification)).toHaveLength(1);
      expect(readOutbox(dir).map((m) => [m.to, m.template])).toEqual([["riley@example.com", "account_deleted"]]);

      const [job] = await db.select().from(schema.deletionJob);
      expect(job).toMatchObject({ status: "verified", userId: null, customerId: null, attempts: 1 });
      expect(job.verifiedAt).toBeInstanceOf(Date);
      expect(job.found).toEqual({ tables: {}, objects: 0, customer: false });

      // The other account is untouched.
      expect(await db.select().from(schema.user).where(eq(schema.user.id, other.user.id))).toHaveLength(1);
      expect((await other.storage.list(other.prefix)).length).toBe(2);
    } finally {
      await close();
    }
  });

  it("never throws: a storage that throws leaves the job failed with a code, and attempts count up", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { user } = await seedAccount(db, "riley@example.com");
      const broken: DeletionDeps = {
        storage: {
          list: async () => [],
          deletePrefix: async () => {
            throw new Error("disk on fire");
          },
          delete: async () => {},
        },
        billing: null,
        email: null,
        now,
        hosted: true,
      };
      const requested = await requestDeletion(db, user.id, broken);
      if (!requested.ok) throw new Error("request failed");
      await expect(runDeletion(db, requested.data.jobId, broken)).resolves.toBeUndefined();
      await expect(runDeletion(db, requested.data.jobId, broken)).resolves.toBeUndefined();
      const [job] = await db.select().from(schema.deletionJob);
      expect(job).toMatchObject({ status: "failed", errorCode: "storage_error", attempts: 2 });
      // It got no further than the storage step, so the user row is still there.
      expect(await db.select().from(schema.user).where(eq(schema.user.id, user.id))).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("fails the job when the billing port cannot delete the customer, before touching data", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { user, storage } = await seedAccount(db, "riley@example.com");
      const deps: DeletionDeps = {
        storage,
        billing: {
          cancelNow: async () => ({ ok: true, data: null }),
          deleteCustomer: async () => ({ ok: false, code: "billing_error", message: "down" }),
          customerExists: async () => ({ ok: true, data: true }),
        },
        email: null,
        now,
        hosted: true,
      };
      const requested = await requestDeletion(db, user.id, deps);
      if (!requested.ok) throw new Error("request failed");
      await db.update(schema.deletionJob).set({ customerId: "cus_northwind" }).where(eq(schema.deletionJob.id, requested.data.jobId));
      await runDeletion(db, requested.data.jobId, deps);
      const [job] = await db.select().from(schema.deletionJob);
      expect(job).toMatchObject({ status: "failed", errorCode: "billing_error" });
      expect(await db.select().from(schema.user).where(eq(schema.user.id, user.id))).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("does nothing for a job that is already verified", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { user } = await seedAccount(db, "riley@example.com");
      const deps: DeletionDeps = { storage: createMemoryStorage(), billing: null, email: null, now, hosted: true };
      const requested = await requestDeletion(db, user.id, deps);
      if (!requested.ok) throw new Error("request failed");
      await runDeletion(db, requested.data.jobId, deps);
      await runDeletion(db, requested.data.jobId, deps);
      const [job] = await db.select().from(schema.deletionJob);
      expect(job).toMatchObject({ status: "verified", attempts: 1 });
    } finally {
      await close();
    }
  });
});
