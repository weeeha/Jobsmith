import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { seedOpportunity, stageIdsByKind } from "../helpers/opportunity-fixture";
import { scheduleStage } from "@/lib/pipeline/schedule";
import { closeOpportunity } from "@/lib/pipeline/close";
import { expectOk } from "../helpers/result";

const NOW = new Date("2026-11-20T15:00:00.000Z");

describe("stage.listTimed", () => {
  it("returns the user's own timed stages with the job's status, role and company", async () => {
    const { db, close } = await makeTestDb();
    try {
      const me = scoped(db, (await createTestUser(db, "calendar-me@example.com")).id);
      const other = scoped(db, (await createTestUser(db, "calendar-other@example.com")).id);

      const lead = await seedOpportunity(me, { companyName: "Northwind Labs", roleTitle: "Design Lead" }, NOW);
      const leadStages = await stageIdsByKind(me, lead.id);
      expectOk(await scheduleStage(me, lead.id, leadStages.hiring_manager!, { scheduledAt: new Date("2026-11-26T20:00:00.000Z"), format: "video" }, NOW));

      const old = await seedOpportunity(me, { companyName: "Lumen Health", roleTitle: "Principal Designer" }, NOW);
      const oldStages = await stageIdsByKind(me, old.id);
      expectOk(await scheduleStage(me, old.id, oldStages.recruiter_screen!, { scheduledAt: new Date("2026-11-21T15:00:00.000Z"), format: "phone" }, NOW));
      expectOk(await closeOpportunity(me, old.id, "withdrawn", NOW));

      // Another user's scheduled call never shows up.
      const theirs = await seedOpportunity(other, { companyName: "Acme Robotics", roleTitle: "Staff Designer" }, NOW);
      const theirStages = await stageIdsByKind(other, theirs.id);
      expectOk(await scheduleStage(other, theirs.id, theirStages.recruiter_screen!, { scheduledAt: new Date("2026-11-22T15:00:00.000Z"), format: "phone" }, NOW));

      const timed = await me.stage.listTimed();
      expect(timed.map((t) => [t.role, t.company, t.label, t.status, t.jobStatus, t.scheduledAt.toISOString()]).sort()).toEqual([
        ["Design Lead", "Northwind Labs", "Hiring manager", "scheduled", "active", "2026-11-26T20:00:00.000Z"],
        ["Principal Designer", "Lumen Health", "Recruiter screen", "scheduled", "closed", "2026-11-21T15:00:00.000Z"],
      ]);
      // Stages with no time (Saved, Applied and the rest) are not returned.
      expect(timed).toHaveLength(2);
      expect(timed.find((t) => t.role === "Design Lead")!.slug).toBe(lead.slug);
    } finally {
      await close();
    }
  });
});
