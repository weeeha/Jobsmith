import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { seedJobs } from "@/lib/demo/seed-jobs";
import { loadFunnel } from "@/lib/funnel/load";

describe("funnel on the demo seed", () => {
  it("after seedJobs, the 90 day window gives the hand-computed counts, conversions and response", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "funnel-demo@example.com");
      const s = scoped(db, user.id);
      await seedJobs(s);
      const report = await loadFunnel(s, "90d", new Date());
      expect(report.tiles).toMatchObject({ jobs: 6, applied: 5, interviews: 4, offers: 0 });
      expect(report.reached.map((r) => r.reached)).toEqual([6, 5, 4, 3, 2, 1, 0, 0]);
      expect(report.reached.slice(1).map((r) => r.conversion!.label)).toEqual(["5 of 6", "4 of 5", "3 of 4", "2 of 3", "1 of 2", "0 of 1", "0 of 0"]);
      expect(report.response).toMatchObject({ responded: 4, waiting: 1, noResponse: 0 });
      expect(report.response.rate.label).toBe("4 of 4");
      expect(report.closes.map((c) => c.line)).toEqual(["Panel: 1 rejected"]);
      expect(report.companies.map((c) => [c.name, c.jobs])).toEqual([
        ["Acme Robotics", 2],
        ["Lumen Health", 2],
        ["Northwind Labs", 2],
      ]);
    } finally {
      await close();
    }
  });
});
