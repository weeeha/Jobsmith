import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { seedOpportunity } from "../helpers/opportunity-fixture";
import { adoptFit } from "@/lib/fit/adopt";
import { FIT_VERSION, type StoredFit } from "@/lib/fit/stored";

const fit = (score: number): StoredFit => ({
  v: FIT_VERSION,
  score,
  summary: "A close match.",
  pros: ["Craft"],
  cons: [],
  modelId: "fake",
  scoredAt: "2026-12-01T10:00:00.000Z",
});

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `adopt-${Math.random().toString(36).slice(2)}@example.com`);
  const other = await createTestUser(db, `adopt-o-${Math.random().toString(36).slice(2)}@example.com`);
  return { s: scoped(db, user.id), o: scoped(db, other.id), close };
}

describe("adoptFit", () => {
  it("copies score and fit onto a job with fit_status none and sets done", async () => {
    const { s, close } = await setup();
    try {
      const job = await seedOpportunity(s);
      expect(await adoptFit(s, job.id, { score: 81, fit: fit(81) })).toBe(true);
      const row = (await s.opportunity.getById(job.id))!;
      expect(row).toMatchObject({ fitStatus: "done", fitScore: 81 });
      expect(row.fit).toMatchObject({ score: 81 });
    } finally {
      await close();
    }
  });

  it("never overwrites a done score", async () => {
    const { s, close } = await setup();
    try {
      const job = await seedOpportunity(s);
      await adoptFit(s, job.id, { score: 81, fit: fit(81) });
      expect(await adoptFit(s, job.id, { score: 40, fit: fit(40) })).toBe(false);
      expect((await s.opportunity.getById(job.id))!.fitScore).toBe(81);
    } finally {
      await close();
    }
  });

  it("returns false for another user's job", async () => {
    const { s, o, close } = await setup();
    try {
      const job = await seedOpportunity(s);
      expect(await adoptFit(o, job.id, { score: 70, fit: fit(70) })).toBe(false);
      expect((await s.opportunity.getById(job.id))!.fitStatus).toBe("none");
    } finally {
      await close();
    }
  });
});
