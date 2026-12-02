import { describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedProfile } from "../helpers/profile";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { fingerprintOf } from "@/lib/debrief/fingerprint";
import { decideGroup, decideSuggestion, editSuggestion, loadReview, markReviewed, setOccurredAt } from "@/lib/debrief/review";
import type { SuggestionKind } from "@/lib/debrief/values";
import { expectFail, expectOk } from "../helpers/result";

const NOW = new Date("2026-12-01T12:00:00Z");
const KEY = "debrief-recruiter-screen";

async function setup(email: string) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, email);
  const s = scoped(db, user.id);
  await seedProfile(s, { timezone: "UTC" });
  const created = expectOk(await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Designer" }));
  const stage = (await s.stage.listForOpportunity(created.id)).find((st) => st.kind === "recruiter_screen")!;
  return { db, s, close, oppId: created.id, stage };
}

const payloads: Record<SuggestionKind, unknown> = {
  asked: { v: 1, askedText: "Why this company?", outcome: "held", reason: null, match: null, candidates: [], markTo: null, newQuestion: null },
  library: { v: 1, mode: "create", itemId: null, kind: "story", title: "Launch story", bodyMd: "Body", questionKey: null, tags: [] },
  follow_up: { v: 1, text: "Send the portfolio", dueOn: null },
  outcome: { v: 1, rating: 4, summaryMd: "Went well" },
  pipeline: { v: 1, action: "move", kind: "hiring_manager", reason: null },
};

async function addDebrief(c: Awaited<ReturnType<typeof setup>>, input: "form" | "push" = "push", at = NOW) {
  return c.s.debrief.insert({ opportunityId: c.oppId, stageId: c.stage.id, artifactKey: KEY, input, occurredAt: at });
}

async function addSuggestion(c: Awaited<ReturnType<typeof setup>>, debriefId: string, kind: SuggestionKind, position: number, extra: Record<string, unknown> = {}) {
  const [row] = await c.s.debriefSuggestion.insertMany([
    {
      debriefId,
      opportunityId: c.oppId,
      stageId: c.stage.id,
      position,
      kind,
      analyzer: "parser",
      payload: payloads[kind],
      fingerprint: fingerprintOf({ kind, stageId: c.stage.id, target: `${kind}-${position}` }),
      ...extra,
    },
  ]);
  return row!;
}

describe("review library", () => {
  it("covers the whole document: every debrief row with the same job and artifact_key, superseded rows left out", async () => {
    const c = await setup("doc@example.com");
    try {
      const first = await addDebrief(c, "push", new Date("2026-12-01T10:00:00Z"));
      const second = await addDebrief(c, "push", new Date("2026-12-01T11:00:00Z"));
      const other = await c.s.debrief.insert({ opportunityId: c.oppId, artifactKey: "debrief-other", input: "push", occurredAt: NOW });
      await addSuggestion(c, first.id, "asked", 0);
      await addSuggestion(c, first.id, "library", 1, { status: "superseded" });
      await addSuggestion(c, second.id, "follow_up", 0);
      await addSuggestion(c, other.id, "outcome", 0);
      const view = expectOk(await loadReview(c.s, c.oppId, second.id));
      expect(view.rows.map((r) => r.id)).toEqual([first.id, second.id]);
      expect(view.groups.asked).toHaveLength(1);
      expect(view.groups.library).toHaveLength(0);
      expect(view.groups.follow_up).toHaveLength(1);
      expect(view.groups.outcome).toHaveLength(0);
      expect(view.pendingCount).toBe(2);
      expect(view.stage).toMatchObject({ id: c.stage.id, kind: "recruiter_screen" });
      expect(view.source).toBe("From your debrief");
    } finally {
      await c.close();
    }
  });

  it("the source reads 'From your quick form' for a form input", async () => {
    const c = await setup("src@example.com");
    try {
      const d = await addDebrief(c, "form");
      expect(expectOk(await loadReview(c.s, c.oppId, d.id)).source).toBe("From your quick form");
    } finally {
      await c.close();
    }
  });

  it("groups come in order asked, library, follow_up, outcome, pipeline, each row with today's mark and next action", async () => {
    const c = await setup("order@example.com");
    try {
      const d = await addDebrief(c);
      await c.s.opportunity.update(c.oppId, { nextAction: "Email the recruiter" });
      const key = "a".repeat(16);
      const asked = { ...(payloads.asked as object), match: { questionKey: key, artifactKey: null, number: 1, questionText: "Why us?", similarity: 0.9 } };
      await addSuggestion(c, d.id, "pipeline", 4);
      await addSuggestion(c, d.id, "follow_up", 2);
      await addSuggestion(c, d.id, "asked", 0, { payload: asked, questionKey: key });
      await c.s.prepMark.applyMark({ scope: "job", opportunityId: c.oppId, questionKey: key, level: "shaky", markedAt: NOW, drilled: false });
      const view = expectOk(await loadReview(c.s, c.oppId, d.id));
      expect(Object.keys(view.groups)).toEqual(["asked", "library", "follow_up", "outcome", "pipeline"]);
      expect(view.groups.asked[0]!.live).toEqual({ mark: "shaky", nextAction: null });
      expect(view.groups.follow_up[0]!.live).toEqual({ mark: null, nextAction: "Email the recruiter" });
    } finally {
      await c.close();
    }
  });

  it("accept and reject write status and decided_at at once; reset returns to pending", async () => {
    const c = await setup("decide@example.com");
    try {
      const d = await addDebrief(c);
      const row = await addSuggestion(c, d.id, "library", 0);
      expectOk(await decideSuggestion(c.s, row.id, "accept", NOW));
      expect(await c.s.debriefSuggestion.getById(row.id)).toMatchObject({ status: "accepted", decidedAt: NOW });
      expectOk(await decideSuggestion(c.s, row.id, "reject", NOW));
      expect(await c.s.debriefSuggestion.getById(row.id)).toMatchObject({ status: "rejected", decidedAt: NOW });
      expectOk(await decideSuggestion(c.s, row.id, "reset", NOW));
      expect(await c.s.debriefSuggestion.getById(row.id)).toMatchObject({ status: "pending", decidedAt: null });
    } finally {
      await c.close();
    }
  });

  it("a decision on an applied suggestion returns already_applied", async () => {
    const c = await setup("applied@example.com");
    try {
      const d = await addDebrief(c);
      const row = await addSuggestion(c, d.id, "library", 0, { status: "accepted", decidedAt: NOW, appliedAt: NOW });
      for (const decision of ["accept", "reject", "reset"] as const) {
        expectFail(await decideSuggestion(c.s, row.id, decision, NOW), "already_applied");
      }
      expectFail(await editSuggestion(c.s, row.id, payloads.library, NOW), "already_applied");
      expect(await c.s.debriefSuggestion.getById(row.id)).toMatchObject({ status: "accepted" });
    } finally {
      await c.close();
    }
  });

  it("a decision or edit that loses a race with Apply returns already_applied and changes nothing", async () => {
    const c = await setup("race@example.com");
    try {
      const d = await addDebrief(c);
      const row = await addSuggestion(c, d.id, "follow_up", 0, { status: "accepted", decidedAt: NOW });
      const stale = (await c.s.debriefSuggestion.getById(row.id))!;
      // Apply commits between the read and the write.
      await c.s.debriefSuggestion.update(row.id, { appliedAt: NOW });
      const read = vi.spyOn(c.s.debriefSuggestion, "getById");
      read.mockResolvedValueOnce(stale);
      expectFail(await decideSuggestion(c.s, row.id, "reject", NOW), "already_applied");
      read.mockResolvedValueOnce(stale);
      expectFail(await editSuggestion(c.s, row.id, { v: 1, text: "Changed", dueOn: null }, NOW), "already_applied");
      read.mockRestore();
      expect(await c.s.debriefSuggestion.getById(row.id)).toMatchObject({ status: "accepted", editedPayload: null, decidedAt: NOW });
      // decideGroup does not count an applied row either
      expect(expectOk(await decideGroup(c.s, d.id, "follow_up", NOW)).accepted).toBe(0);
    } finally {
      await c.close();
    }
  });

  it("decideGroup accepts every pending row of the group and counts them", async () => {
    const c = await setup("group@example.com");
    try {
      const first = await addDebrief(c);
      const second = await addDebrief(c);
      const a = await addSuggestion(c, first.id, "follow_up", 0);
      const b = await addSuggestion(c, second.id, "follow_up", 0);
      const rejected = await addSuggestion(c, first.id, "follow_up", 1, { status: "rejected", decidedAt: NOW });
      const otherKind = await addSuggestion(c, first.id, "library", 2);
      const out = expectOk(await decideGroup(c.s, second.id, "follow_up", NOW));
      expect(out).toEqual({ accepted: 2 });
      for (const id of [a.id, b.id]) expect(await c.s.debriefSuggestion.getById(id)).toMatchObject({ status: "accepted", decidedAt: NOW });
      expect((await c.s.debriefSuggestion.getById(rejected.id))!.status).toBe("rejected");
      expect((await c.s.debriefSuggestion.getById(otherKind.id))!.status).toBe("pending");
    } finally {
      await c.close();
    }
  });

  it("editSuggestion stores edited_payload and accepts; an invalid payload changes nothing", async () => {
    const c = await setup("edit@example.com");
    try {
      const d = await addDebrief(c);
      const row = await addSuggestion(c, d.id, "follow_up", 0);
      expectFail(await editSuggestion(c.s, row.id, { v: 1, text: "", dueOn: null }, NOW), "invalid");
      expect(await c.s.debriefSuggestion.getById(row.id)).toMatchObject({ status: "pending", editedPayload: null, decidedAt: null });
      expectOk(await editSuggestion(c.s, row.id, { v: 1, text: "Send the case study", dueOn: "2026-12-10" }, NOW));
      expect(await c.s.debriefSuggestion.getById(row.id)).toMatchObject({
        status: "accepted",
        decidedAt: NOW,
        editedPayload: { v: 1, text: "Send the case study", dueOn: "2026-12-10" },
      });
    } finally {
      await c.close();
    }
  });

  it("setOccurredAt moves every row of the document; markReviewed sets reviewed_at and leaves pending rows pending", async () => {
    const c = await setup("dates@example.com");
    try {
      const first = await addDebrief(c);
      const second = await addDebrief(c);
      const other = await c.s.debrief.insert({ opportunityId: c.oppId, artifactKey: "debrief-other", input: "push", occurredAt: NOW });
      const pending = await addSuggestion(c, first.id, "library", 0);
      const at = new Date("2026-11-20T09:00:00Z");
      expectOk(await setOccurredAt(c.s, second.id, at));
      expect((await c.s.debrief.getById(first.id))!.occurredAt).toEqual(at);
      expect((await c.s.debrief.getById(second.id))!.occurredAt).toEqual(at);
      expect((await c.s.debrief.getById(other.id))!.occurredAt).toEqual(NOW);
      expectOk(await markReviewed(c.s, first.id, NOW));
      expect((await c.s.debrief.getById(first.id))!.reviewedAt).toEqual(NOW);
      expect((await c.s.debrief.getById(second.id))!.reviewedAt).toEqual(NOW);
      expect((await c.s.debrief.getById(other.id))!.reviewedAt).toBeNull();
      expect((await c.s.debriefSuggestion.getById(pending.id))!.status).toBe("pending");
    } finally {
      await c.close();
    }
  });

  it("another user's debrief id is not_found", async () => {
    const c = await setup("owner@example.com");
    try {
      const d = await addDebrief(c);
      const row = await addSuggestion(c, d.id, "library", 0);
      const intruder = scoped(c.db, (await createTestUser(c.db, "intruder@example.com")).id) as Scoped;
      expectFail(await loadReview(intruder, c.oppId, d.id), "not_found");
      expectFail(await decideSuggestion(intruder, row.id, "accept", NOW), "not_found");
      expectFail(await decideGroup(intruder, d.id, "library", NOW), "not_found");
      expectFail(await editSuggestion(intruder, row.id, payloads.library, NOW), "not_found");
      expectFail(await setOccurredAt(intruder, d.id, NOW), "not_found");
      expectFail(await markReviewed(intruder, d.id, NOW), "not_found");
      expect((await c.s.debriefSuggestion.getById(row.id))!.status).toBe("pending");
    } finally {
      await c.close();
    }
  });
});
