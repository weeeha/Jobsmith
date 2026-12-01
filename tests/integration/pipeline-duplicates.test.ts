import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { seedOpportunity } from "../helpers/opportunity-fixture";
import { findActiveDuplicate, findClosedDuplicate } from "@/lib/pipeline/duplicates";

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `dup-${Math.random().toString(36).slice(2)}@example.com`);
  return { s: scoped(db, user.id), close };
}
const parts = { companyName: "Northwind Traders", roleTitle: "Product Designer", location: "Remote" };
const closeFields = { status: "closed", closedReason: "withdrawn", closedAt: new Date("2026-12-01T00:00:00Z") } as const;

describe("findClosedDuplicate", () => {
  it("returns the newest closed job with the same hash", async () => {
    const { s, close } = await setup();
    try {
      const older = await seedOpportunity(s, { ...parts }, new Date("2026-10-01T10:00:00Z"));
      await s.opportunity.update(older.id, closeFields);
      const newer = await seedOpportunity(s, { ...parts }, new Date("2026-11-01T10:00:00Z"));
      await s.opportunity.update(newer.id, closeFields);
      // created_at is the row default (now), so the later insert is the newer one.
      expect(await findClosedDuplicate(s, parts)).toEqual({ id: newer.id, slug: newer.slug });
    } finally {
      await close();
    }
  });

  it("ignores active jobs and jobs with another location, and the active finder ignores closed ones", async () => {
    const { s, close } = await setup();
    try {
      const active = await seedOpportunity(s, { ...parts });
      expect(await findClosedDuplicate(s, parts)).toBeNull();
      expect(await findActiveDuplicate(s, parts)).toEqual({ id: active.id, slug: active.slug });
      const other = await seedOpportunity(s, { ...parts, location: "Berlin" });
      await s.opportunity.update(other.id, closeFields);
      expect(await findClosedDuplicate(s, parts)).toBeNull();
      await s.opportunity.update(active.id, closeFields);
      expect(await findActiveDuplicate(s, parts)).toBeNull();
      expect((await findClosedDuplicate(s, parts))?.id).toBe(active.id);
    } finally {
      await close();
    }
  });
});
