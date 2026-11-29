import { afterEach, describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { seedOpportunity, stageIdsByKind } from "../helpers/opportunity-fixture";
import { moveOpportunity } from "@/lib/pipeline/move";
import { setNextAction } from "@/lib/pipeline/next-action";
import { scheduleStage } from "@/lib/pipeline/schedule";
import { closeOpportunity } from "@/lib/pipeline/close";
import { loadHome } from "@/lib/attention/load";
import { INTERVIEW_RESEARCH_KINDS } from "@/lib/attention/items";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { snoozeItem } from "@/lib/attention/snooze";
import { upsertArtifacts } from "@/lib/artifacts/upsert";
import { saveArtifactEdit } from "@/lib/artifacts/edit";
import { expectOk, expectFail } from "../helpers/result";
import { resetRegistry, withRegistry } from "../helpers/packs";
import { parsePack } from "@/lib/packs/schema";
import hiddenKind from "../fixtures/packs/hidden-kind.json";

afterEach(() => resetRegistry());

const NOW = new Date("2026-10-15T15:00:00.000Z");
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);

describe("loadHome columns under a pack", () => {
  it("returns the visible columns with the pack's titles, plus a hidden kind that holds a card", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "home-hidden@example.com");
      const s = scoped(db, user.id);
      const parsed = parsePack(hiddenKind);
      if (!parsed.ok) throw new Error("fixture invalid");
      withRegistry([parsed.pack]);
      await s.profile.setPack("hidden-kind", 1);
      const job = await seedOpportunity(s, { companyName: "Acme Robotics", roleTitle: "Designer" }, ago(5));
      const before = await loadHome(s, NOW);
      expect(before.columns.map((c) => c.kind)).not.toContain("portfolio_case");
      expect(before.columns).toHaveLength(6);
      expectOk(await moveOpportunity(s, job.id, { kind: "portfolio_case" }, ago(1)));
      const after = await loadHome(s, NOW);
      expect(after.columns).toHaveLength(7);
      expect(after.columns.find((c) => c.kind === "portfolio_case")).toMatchObject({ title: "Portfolio / case", count: 1 });
    } finally {
      await close();
    }
  });
});

describe("loadHome", () => {
  it("builds the attention list, column counts and recent pushes from the database", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "home-owner@example.com");
      const s = scoped(db, user.id);
      await s.profile.upsert({ timezone: "America/New_York" });

      const saved = await seedOpportunity(s, { companyName: "Acme Robotics", roleTitle: "Staff Product Designer" }, ago(5));
      const applied = await seedOpportunity(s, { companyName: "Northwind Labs", roleTitle: "Product Designer" }, ago(12));
      expectOk(await moveOpportunity(s, applied.id, { kind: "applied" }, ago(10)));
      const screening = await seedOpportunity(s, { companyName: "Lumen Health", roleTitle: "Design Lead" }, ago(3));
      expectOk(await moveOpportunity(s, screening.id, { kind: "recruiter_screen" }, ago(2)));
      const screenStage = (await stageIdsByKind(s, screening.id)).recruiter_screen;
      expectOk(await scheduleStage(s, screening.id, screenStage, { scheduledAt: new Date(NOW.getTime() + 20 * 3_600_000), format: "phone" }, ago(2)));
      expectOk(await setNextAction(s, screening.id, { text: "Send portfolio link", at: ago(1) }));

      const closed = await seedOpportunity(s, { companyName: "Acme Robotics", roleTitle: "Principal Designer" }, ago(9));
      expectOk(await closeOpportunity(s, closed.id, "withdrawn", ago(1)));

      const company = (await s.company.list()).find((c) => c.name === "Lumen Health")!;
      await s.artifact.insert({ opportunityId: null, companyId: company.id, stageId: null, key: "research", version: 1, kind: "research", title: "Lumen Health research", bodyMd: "# R", contentHash: "h1", sourceHash: "h1", origin: "pushed" });
      await s.artifact.insert({ opportunityId: screening.id, companyId: null, stageId: null, key: "call-card", version: 1, kind: "call_card", title: "Call card", bodyMd: "# C", contentHash: "h2", sourceHash: "h2", origin: "pushed" });
      await s.artifact.insert({ opportunityId: screening.id, companyId: null, stageId: null, key: "cv", version: 1, kind: "cv", title: "CV", bodyMd: "# CV", contentHash: "h3", sourceHash: "h3", origin: "pasted" });

      const home = await loadHome(s, NOW);
      expect(home.timeZone).toBe("America/New_York");
      expect(home.items.map((i) => `${i.kind}:${i.job.slug}`)).toEqual([
        `interview:${screening.slug}`,
        `due:${screening.slug}`,
        `follow_up:${applied.slug}`,
        `saved:${saved.slug}`,
      ]);
      expect(home.columns.map((c) => [c.title, c.count])).toEqual([
        ["Saved", 1], ["Applied", 1], ["Recruiter", 1], ["Hiring manager", 0], ["Portfolio / case", 0], ["Panel / final", 0], ["Offer", 0],
      ]);
      expect(home.pushes.map((p) => p.title).sort()).toEqual(["Call card", "Lumen Health research"]);
      const research = home.pushes.find((p) => p.title === "Lumen Health research")!;
      expect(research.job).toBeNull();
      expect(research.companyName).toBe("Lumen Health");
      expect(research.companyJobSlug).toBe(screening.slug);
      expect(research.key).toBe("research");
      const card = home.pushes.find((p) => p.title === "Call card")!;
      expect(card.job).toEqual({ slug: screening.slug, roleTitle: "Design Lead" });
      // Lumen Health's company-wide research covers the screening job.
      const interview = home.items.find((i) => i.kind === "interview");
      expect(interview?.kind === "interview" && interview.researched).toBe(true);
    } finally {
      await close();
    }
  });

  it("counts research and people notes, the job's own or its company's, and not a fit brief", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "research-owner@example.com");
      const s = scoped(db, user.id);
      const doc = (scope: { opportunityId: string } | { companyId: string }, kind: "research" | "people_notes" | "fit_brief") =>
        s.artifact.insert({
          opportunityId: null,
          companyId: null,
          ...scope,
          stageId: null,
          key: kind,
          version: 1,
          kind,
          title: kind,
          bodyMd: "# D",
          contentHash: kind,
          sourceHash: kind,
          origin: "pasted",
        });

      const ownNotes = await seedOpportunity(s, { companyName: "Northwind Labs" }, ago(5));
      const viaCompany = await seedOpportunity(s, { companyName: "Lumen Health", roleTitle: "Design Lead" }, ago(5));
      const sameCompany = await seedOpportunity(s, { companyName: "Lumen Health", roleTitle: "Staff Designer" }, ago(5));
      const fitOnly = await seedOpportunity(s, { companyName: "Acme Robotics" }, ago(5));
      const nothing = await seedOpportunity(s, { companyName: "Globex" }, ago(5));

      await doc({ opportunityId: ownNotes.id }, "people_notes");
      const lumen = (await s.company.list()).find((c) => c.name === "Lumen Health")!;
      await doc({ companyId: lumen.id }, "research");
      await doc({ opportunityId: fitOnly.id }, "fit_brief");

      const ids = await s.artifact.opportunityIdsWithKinds(INTERVIEW_RESEARCH_KINDS);
      expect(ids).toEqual(new Set([ownNotes.id, viaCompany.id, sameCompany.id]));
      expect(ids.has(fitOnly.id) || ids.has(nothing.id)).toBe(false);
    } finally {
      await close();
    }
  });
});

describe("snoozeItem", () => {
  it("sets the next action to 09:00 in the profile zone and uses the rule's default text", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "snooze-owner@example.com");
      const s = scoped(db, user.id);
      await s.profile.upsert({ timezone: "America/New_York" });
      const job = await seedOpportunity(s, {}, ago(5));

      const result = expectOk(await snoozeItem(s, { opportunityId: job.id, kind: "saved", days: 3, stageId: null }, NOW));
      expect(result.at.toISOString()).toBe("2026-10-18T13:00:00.000Z");
      const row = await s.opportunity.getById(job.id);
      expect(row?.nextAction).toBe("Apply or drop");
      expect(row?.nextActionAt?.toISOString()).toBe("2026-10-18T13:00:00.000Z");

      // A second snooze keeps the text that is now set.
      expectOk(await snoozeItem(s, { opportunityId: job.id, kind: "saved", days: 1, stageId: null }, NOW));
      expect((await s.opportunity.getById(job.id))?.nextAction).toBe("Apply or drop");
    } finally {
      await close();
    }
  });

  it("names the stage for a passed interview and refuses another user's job", async () => {
    const { db, close } = await makeTestDb();
    try {
      const alice = await createTestUser(db, "snooze-alice@example.com");
      const bob = await createTestUser(db, "snooze-bob@example.com");
      const a = scoped(db, alice.id);
      const job = await seedOpportunity(a, {}, ago(5));
      const stageId = (await stageIdsByKind(a, job.id)).hiring_manager;

      expectOk(await snoozeItem(a, { opportunityId: job.id, kind: "passed", days: 1, stageId }, NOW));
      expect((await a.opportunity.getById(job.id))?.nextAction).toBe("Add notes for Hiring manager");

      expectFail(await snoozeItem(scoped(db, bob.id), { opportunityId: job.id, kind: "passed", days: 1, stageId }, NOW), "not_found");
    } finally {
      await close();
    }
  });

  it("loadHome counts only the job's own rows and marks, not another job's with the same question key", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "prep-line-owner@example.com");
      const s = scoped(db, user.id);
      const mine = await seedOpportunity(s, { companyName: "Lumen Health", roleTitle: "Design Lead" }, ago(3));
      const other = await seedOpportunity(s, { companyName: "Acme Robotics", roleTitle: "Designer" }, ago(3));
      const KEYS = ["a".repeat(16), "b".repeat(16), "c".repeat(16)];

      async function bank(opportunityId: string, keys: string[]) {
        const artifact = await s.artifact.insert({ opportunityId, companyId: null, stageId: null, key: "bank", version: 1, kind: "question_bank", title: "Bank", bodyMd: "# B", contentHash: "h", sourceHash: "h", origin: "pushed" });
        await s.prepQuestion.replaceForArtifactKey(
          opportunityId,
          "bank",
          keys.map((k, i) => ({ opportunityId, artifactId: artifact.id, artifactVersion: 1, artifactKey: "bank", number: i + 1, position: i, question: `Q${i}`, questionKey: k })),
        );
      }
      await bank(mine.id, KEYS);
      await bank(other.id, [KEYS[0]]);
      const mark = (opportunityId: string, questionKey: string, level: "solid" | "okay") =>
        s.prepMark.applyMark({ scope: "job", opportunityId, questionKey, level, markedAt: ago(1), drilled: false });
      await mark(mine.id, KEYS[0], "solid");
      await mark(mine.id, KEYS[1], "okay");
      await mark(other.id, KEYS[0], "solid");
      await mark(other.id, KEYS[1], "solid"); // a mark with no row in that job

      const screenStage = (await stageIdsByKind(s, mine.id)).recruiter_screen;
      expectOk(await moveOpportunity(s, mine.id, { kind: "recruiter_screen" }, ago(2)));
      expectOk(await scheduleStage(s, mine.id, screenStage, { scheduledAt: new Date(NOW.getTime() + 20 * 3_600_000), format: "phone" }, ago(2)));

      const home = await loadHome(s, NOW);
      const interview = home.items.find((i) => i.kind === "interview");
      expect(interview?.kind === "interview" && interview.prep).toEqual({ questions: 3, solid: 1 });

      // Another user's rows never show up in this user's map, or the reverse.
      const stranger = scoped(db, (await createTestUser(db, "prep-line-stranger@example.com")).id);
      expect((await stranger.prepQuestion.keysByOpportunity()).size).toBe(0);
      expect((await s.prepQuestion.keysByOpportunity()).get(mine.id)).toHaveLength(3);
    } finally {
      await close();
    }
  });
});

describe("research age for Home", () => {
  async function setup(email: string) {
    const { db, close } = await makeTestDb();
    const user = await createTestUser(db, email);
    const s = scoped(db, user.id);
    await s.profile.upsert({ timezone: "America/New_York" });
    const job = await seedOpportunity(s, { companyName: "Lumen Health", roleTitle: "Design Lead" }, ago(60));
    expectOk(await moveOpportunity(s, job.id, { kind: "recruiter_screen" }, ago(50)));
    const stage = (await stageIdsByKind(s, job.id)).recruiter_screen;
    expectOk(await scheduleStage(s, job.id, stage, { scheduledAt: new Date(NOW.getTime() + 20 * 3_600_000), format: "phone" }, ago(50)));
    // createdAt comes from the database clock, so the pushed row is moved back to the date under test.
    const push = async (key: string, kind: string, scope: "opportunity" | "company", at: Date) => {
      const out = await upsertArtifacts(s, job.id, [{ key, kind, title: key, scope, stage: null, bodyMd: `# ${key}` }], { origin: "pushed", now: at });
      await db.update(schema.artifact).set({ createdAt: at }).where(eq(schema.artifact.key, key));
      return out;
    };
    const interview = async () => {
      const item = (await loadHome(s, NOW)).items.find((i) => i.kind === "interview");
      if (item?.kind !== "interview") throw new Error("no interview item");
      return item;
    };
    return { s, close, job, push, interview };
  }

  it("newest research or people notes 41 days old gives researchAgeDays 41; a fit brief alone does not count", async () => {
    const { close, push, interview } = await setup("age1@example.com");
    try {
      expectOk(await push("fit", "fit_brief", "opportunity", ago(2)));
      expect((await interview()).researchAgeDays).toBeNull();
      expect((await interview()).researched).toBe(false);
      expectOk(await push("recon", "research", "opportunity", ago(41)));
      const item = await interview();
      expect(item.researched).toBe(true);
      expect(item.researchAgeDays).toBe(41);
    } finally {
      await close();
    }
  });

  it("a company-wide people notes document counts for every job at that company, and the newest document wins", async () => {
    const { s, close, push, interview } = await setup("age2@example.com");
    try {
      expectOk(await push("recon", "research", "opportunity", ago(90)));
      expectOk(await push("people", "people_notes", "company", ago(35)));
      expect((await interview()).researchAgeDays).toBe(35);
      const other = await seedOpportunity(s, { companyName: "Lumen Health", roleTitle: "Staff Designer" }, ago(5));
      const ages = await s.artifact.newestResearchAtByOpportunity(INTERVIEW_RESEARCH_KINDS);
      expect(ages.get(other.id)).toEqual(ago(35));
    } finally {
      await close();
    }
  });

  it("an in-place edit of the research document resets the age", async () => {
    const { s, close, job, push, interview } = await setup("age3@example.com");
    try {
      expectOk(await push("recon", "research", "opportunity", ago(41)));
      expect((await interview()).researchAgeDays).toBe(41);
      expectOk(await saveArtifactEdit(s, job.id, { scope: "opportunity", key: "recon" }, "# recon\nEdited today", 1, ago(2)));
      expect((await interview()).researchAgeDays).toBe(2);
    } finally {
      await close();
    }
  });
});
