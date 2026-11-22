import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { seedOpportunity, stageIdsByKind } from "../helpers/opportunity-fixture";
import { markResearched } from "@/lib/pipeline/research";
import { scheduleStage } from "@/lib/pipeline/schedule";
import { moveOpportunity } from "@/lib/pipeline/move";
import { loadHome } from "@/lib/attention/load";
import { eventText } from "@/lib/pipeline/event-text";
import { expectOk } from "../helpers/result";

const NOW = new Date("2026-10-15T15:00:00.000Z");

describe("markResearched", () => {
  it("writes one research_acknowledged event, however many times it is asked", async () => {
    const { db, close } = await makeTestDb();
    try {
      const s = scoped(db, (await createTestUser(db, "ack1@example.com")).id);
      const job = await seedOpportunity(s);
      expectOk(await markResearched(s, job.id, NOW));
      expectOk(await markResearched(s, job.id, NOW));
      const events = (await s.event.listForOpportunity(job.id)).filter((e) => e.kind === "research_acknowledged");
      expect(events).toHaveLength(1);
      expect(eventText(events[0])).toBe("Marked as researched.");
    } finally {
      await close();
    }
  });

  it("fails for an unknown job and cannot reach another user's job", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = scoped(db, (await createTestUser(db, "ack2a@example.com")).id);
      const b = scoped(db, (await createTestUser(db, "ack2b@example.com")).id);
      const job = await seedOpportunity(a);
      const missing = await markResearched(a, crypto.randomUUID(), NOW);
      expect(missing).toMatchObject({ ok: false, code: "not_found" });
      const theirs = await markResearched(b, job.id, NOW);
      expect(theirs).toMatchObject({ ok: false, code: "not_found" });
      expect(await a.event.opportunityIdsWithKind("research_acknowledged")).toEqual(new Set());
    } finally {
      await close();
    }
  });
});

describe("attention after marking as researched", () => {
  async function interviewJob(email: string) {
    const { db, close } = await makeTestDb();
    const s = scoped(db, (await createTestUser(db, email)).id);
    const job = await seedOpportunity(s);
    expectOk(await moveOpportunity(s, job.id, { kind: "recruiter_screen" }, NOW));
    const stages = await stageIdsByKind(s, job.id);
    expectOk(await scheduleStage(s, job.id, stages.recruiter_screen, { scheduledAt: new Date(NOW.getTime() + 24 * 3_600_000), format: null }, NOW));
    return { s, job, close };
  }

  const researchedOf = async (s: ReturnType<typeof scoped>) => {
    const item = (await loadHome(s, NOW)).items.find((i) => i.kind === "interview");
    return item?.kind === "interview" ? item.researched : null;
  };

  it("counts as research, so the interview loses No research yet", async () => {
    const { s, job, close } = await interviewJob("ack3@example.com");
    try {
      expect(await researchedOf(s)).toBe(false);
      expectOk(await markResearched(s, job.id, NOW));
      expect(await researchedOf(s)).toBe(true);
    } finally {
      await close();
    }
  });

  it("still does not count a fit brief alone, and counts a research document as before", async () => {
    const { s, job, close } = await interviewJob("ack4@example.com");
    try {
      const base = { opportunityId: job.id, companyId: null, stageId: null, version: 1, contentHash: "h", sourceHash: "h", origin: "pasted" as const, bodyMd: "# x" };
      await s.artifact.insert({ ...base, key: "fit-brief", kind: "fit_brief", title: "Fit brief" });
      expect(await researchedOf(s)).toBe(false);
      await s.artifact.insert({ ...base, key: "research", kind: "research", title: "Research" });
      expect(await researchedOf(s)).toBe(true);
    } finally {
      await close();
    }
  });
});
