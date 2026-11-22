import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser, seedOneOfEach } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";

describe("generation scoped helper", () => {
  it("inserts, reads, updates and clears output for the caller only", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = scoped(db, (await createTestUser(db, "ga@example.com")).id);
      const b = scoped(db, (await createTestUser(db, "gb@example.com")).id);
      const row = await a.generation.insert({ task: "extract_resume", output: { shown: "cleaned" } });
      expect(row.status).toBe("running");
      expect(await a.generation.getById(row.id)).not.toBeNull();
      expect(await b.generation.getById(row.id)).toBeNull();

      const updated = await a.generation.update(row.id, { status: "done", ms: 12 });
      expect(updated?.status).toBe("done");
      expect(updated?.ms).toBe(12);
      expect(await b.generation.update(row.id, { status: "failed" })).toBeNull();

      expect(await b.generation.clearOutput(row.id)).toBe(false);
      expect((await a.generation.getById(row.id))?.output).toEqual({ shown: "cleaned" });
      expect(await a.generation.clearOutput(row.id)).toBe(true);
      expect((await a.generation.getById(row.id))?.output).toBeNull();
    } finally {
      await close();
    }
  });

  it("insert ignores a smuggled user id", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = scoped(db, (await createTestUser(db, "gc@example.com")).id);
      const b = scoped(db, (await createTestUser(db, "gd@example.com")).id);
      const row = await a.generation.insert({ task: "fit_brief", userId: b.userId } as never);
      expect(row.userId).toBe(a.userId);
      expect(await b.generation.getById(row.id)).toBeNull();
    } finally {
      await close();
    }
  });

  it("finds, counts, lists and settles running rows for the caller only", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = scoped(db, (await createTestUser(db, "ge@example.com")).id);
      const b = scoped(db, (await createTestUser(db, "gf@example.com")).id);
      const old = new Date("2026-11-22T09:00:00Z");
      const fresh = new Date("2026-11-22T09:58:00Z");
      const r1 = await a.generation.insert({ task: "fit_brief", inputHash: "h1", startedAt: old });
      const r2 = await a.generation.insert({ task: "tailored_cv", inputHash: "h2", startedAt: fresh });
      const done = await a.generation.insert({ task: "cover_letter", inputHash: "h3", status: "done", startedAt: old });
      await b.generation.insert({ task: "fit_brief", inputHash: "h1", startedAt: old });

      expect((await a.generation.findRunningByHash("h1"))?.id).toBe(r1.id);
      expect(await a.generation.findRunningByHash("h3")).toBeNull();
      expect(await a.generation.countRunning()).toBe(2);
      expect(await b.generation.countRunning()).toBe(1);

      const cutoff = new Date("2026-11-22T09:30:00Z");
      expect((await a.generation.listRunningOlderThan(cutoff, 10)).map((r) => r.id)).toEqual([r1.id]);
      expect(await a.generation.listRunningOlderThan(new Date("2026-11-22T11:00:00Z"), 1)).toHaveLength(1);

      expect(await a.generation.settleIfRunning(done.id, { status: "failed" })).toBeNull();
      expect((await a.generation.getById(done.id))?.status).toBe("done");
      const settled = await a.generation.settleIfRunning(r1.id, { status: "failed", errorCode: "gen_stalled" });
      expect(settled?.status).toBe("failed");
      expect(await a.generation.settleIfRunning(r1.id, { status: "done" })).toBeNull();
      expect(await a.generation.countRunning()).toBe(1);
      expect(r2.status).toBe("running");
    } finally {
      await close();
    }
  });

  it("lists a job's runs newest first, within the limit", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "gg@example.com");
      const a = scoped(db, user.id);
      const b = scoped(db, (await createTestUser(db, "gh@example.com")).id);
      const ids = await seedOneOfEach(a);
      for (let n = 0; n < 3; n += 1) {
        await a.generation.insert({
          task: "fit_brief",
          opportunityId: ids.opportunityId,
          startedAt: new Date(`2026-11-22T10:0${n}:00Z`),
        });
      }
      const listed = await a.generation.listForOpportunity(ids.opportunityId, 2);
      expect(listed.map((r) => r.startedAt.toISOString())).toEqual(["2026-11-22T10:02:00.000Z", "2026-11-22T10:01:00.000Z"]);
      expect(await b.generation.listForOpportunity(ids.opportunityId, 10)).toEqual([]);
    } finally {
      await close();
    }
  });
});

