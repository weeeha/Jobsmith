import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { requestDeletion, runDeletion } from "@/lib/account/delete";
import { verifyDeletion } from "@/lib/account/verify-deletion";
import type { DeletionDeps } from "@/lib/account/ports";
import * as schema from "@/lib/db/schema";
import { makeTestDb } from "../helpers/db";
import { seedAccount } from "../helpers/account";

const now = () => new Date("2026-12-01T10:00:00Z");

describe("verifyDeletion", () => {
  it("catches a table added later: a throwaway table with a user_id column fails the job", async () => {
    const { db, client, close } = await makeTestDb();
    try {
      const { user, storage } = await seedAccount(db, "riley@example.com");
      await client.exec(`create table zz_extra (id serial primary key, user_id text not null)`);
      await client.query(`insert into zz_extra (user_id) values ($1), ($1)`, [user.id]);
      const deps: DeletionDeps = { storage, billing: null, email: null, now, hosted: true };
      const requested = await requestDeletion(db, user.id, deps);
      if (!requested.ok) throw new Error("request failed");
      await runDeletion(db, requested.data.jobId, deps);
      const [job] = await db.select().from(schema.deletionJob);
      expect(job.status).toBe("failed");
      expect(job.errorCode).toBe("leftovers");
      expect(job.found).toEqual({ tables: { zz_extra: 2 }, objects: 0, customer: false });
      // The id stays until the job verifies, so a retry can count again.
      expect(job.userId).toBe(user.id);
    } finally {
      await close();
    }
  });

  it("reports an object left under the prefix", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { user, storage } = await seedAccount(db, "riley@example.com");
      const stubborn: DeletionDeps = {
        storage: {
          list: storage.list.bind(storage),
          deletePrefix: async () => 0,
          delete: async () => {},
        },
        billing: null,
        email: null,
        now,
        hosted: true,
      };
      const requested = await requestDeletion(db, user.id, stubborn);
      if (!requested.ok) throw new Error("request failed");
      await runDeletion(db, requested.data.jobId, stubborn);
      const [job] = await db.select().from(schema.deletionJob);
      expect(job.status).toBe("failed");
      expect((job.found as { objects: number }).objects).toBe(2);
    } finally {
      await close();
    }
  });

  it("verifies on a retry once the leftover is gone, and clears the id", async () => {
    const { db, client, close } = await makeTestDb();
    try {
      const { user, storage } = await seedAccount(db, "riley@example.com");
      await client.exec(`create table zz_extra (id serial primary key, user_id text not null)`);
      await client.query(`insert into zz_extra (user_id) values ($1)`, [user.id]);
      const deps: DeletionDeps = { storage, billing: null, email: null, now, hosted: true };
      const requested = await requestDeletion(db, user.id, deps);
      if (!requested.ok) throw new Error("request failed");
      await runDeletion(db, requested.data.jobId, deps);
      await client.exec(`delete from zz_extra`);
      await runDeletion(db, requested.data.jobId, deps);
      const [job] = await db.select().from(schema.deletionJob).where(eq(schema.deletionJob.id, requested.data.jobId));
      expect(job).toMatchObject({ status: "verified", userId: null, attempts: 2 });
    } finally {
      await close();
    }
  });

  it("asks the billing port whether the customer still exists", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { user } = await seedAccount(db, "riley@example.com");
      const deps: DeletionDeps = {
        storage: null,
        billing: {
          cancelNow: async () => ({ ok: true, data: null }),
          deleteCustomer: async () => ({ ok: true, data: null }),
          customerExists: async () => ({ ok: true, data: true }),
        },
        email: null,
        now,
        hosted: true,
      };
      const requested = await requestDeletion(db, user.id, deps);
      if (!requested.ok) throw new Error("request failed");
      await db.update(schema.deletionJob).set({ customerId: "cus_northwind" }).where(eq(schema.deletionJob.id, requested.data.jobId));
      const result = await verifyDeletion(db, requested.data.jobId, deps);
      expect(result.status).toBe("failed");
      expect(result.found.customer).toBe(true);
    } finally {
      await close();
    }
  });
});
