import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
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
});
