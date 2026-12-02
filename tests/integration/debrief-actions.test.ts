import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import { scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { saveDebriefDocument } from "@/lib/debrief/save";
import { decideGroup } from "@/lib/debrief/review";
import type { QuickForm } from "@/lib/debrief/render";
import {
  saveDebriefAction,
  decideSuggestionAction,
  acceptGroupAction,
  editSuggestionAction,
  applyDebriefAction,
  markReviewedAction,
  deleteDebriefAction,
  setDebriefStageAction,
  setOccurredAtAction,
} from "@/app/(app)/jobs/[slug]/debrief/actions";
import { makeTestDb, createTestUser } from "../helpers/db";
import { expectOk } from "../helpers/result";

// The signed-in user and path revalidation need a live Next.js request, so
// both are stubbed; scopedFor is pointed at a real PGlite database through
// the real scoped(), the harness document-actions.test.ts uses.
const harness = vi.hoisted(() => ({ db: undefined as Db | undefined, userId: "", requireUser: 0, revalidated: [] as string[] }));

vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => {
    harness.requireUser += 1;
    return { id: harness.userId };
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => {
    harness.revalidated.push(path);
  },
}));

vi.mock("@/lib/db/scoped", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/scoped")>();
  return { ...actual, scopedFor: (userId: string) => actual.scoped(harness.db!, userId) };
});

beforeEach(() => {
  harness.requireUser = 0;
  harness.revalidated = [];
});

const FORM: QuickForm = {
  rating: 4,
  asked: [{ text: "How do you decide what not to build?", outcome: "held" }],
  followUps: [{ text: "Send the case study", dueOn: null }],
  next: { kind: "next_round", text: "" },
  anything: null,
};

async function setup(email: string) {
  const { db, close } = await makeTestDb();
  harness.db = db;
  harness.userId = (await createTestUser(db, email)).id;
  const s = scoped(db, harness.userId);
  const created = expectOk(await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Designer" }));
  const stage = (await s.stage.listForOpportunity(created.id)).find((st) => st.kind === "recruiter_screen")!;
  const saved = expectOk(await saveDebriefDocument(s, created.id, { stageId: stage.id, form: FORM, text: null }));
  const suggestions = await s.debriefSuggestion.listForDebriefs([saved.debriefId]);
  return { db, s, close, userId: harness.userId, oppId: created.id, slug: created.slug, stage, debriefId: saved.debriefId, suggestions };
}

function formData(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

const NOT_FOUND = "That debrief no longer exists.";
const NIL = "00000000-0000-4000-8000-000000000000";

// A second user with a job, a stage and a debrief of their own in the same database.
async function strangerIn(c: Awaited<ReturnType<typeof setup>>, email: string) {
  const id = (await createTestUser(c.db, email)).id;
  const s = scoped(c.db, id);
  const created = expectOk(await createOpportunity(s, { companyName: "Contoso", roleTitle: "Writer" }));
  const stage = (await s.stage.listForOpportunity(created.id)).find((st) => st.kind === "recruiter_screen")!;
  const saved = expectOk(await saveDebriefDocument(s, created.id, { stageId: stage.id, form: FORM, text: null }));
  const suggestion = (await s.debriefSuggestion.listForDebriefs([saved.debriefId]))[0]!;
  return { s, oppId: created.id, stage, suggestion };
}

describe("debrief actions", () => {
  it("every action calls requireUser and rejects a non-uuid id before SQL", async () => {
    const c = await setup("ids@example.com");
    try {
      const bad = "not-a-uuid";
      const calls: (() => Promise<{ ok: boolean }>)[] = [
        () => saveDebriefAction(bad, undefined, formData({ text: "x", stageId: c.stage.id })),
        () => decideSuggestionAction(bad, bad, "accept"),
        () => decideSuggestionAction(c.debriefId, bad, "accept"),
        () => acceptGroupAction(bad, "asked"),
        () => editSuggestionAction(bad, bad, {}),
        () => applyDebriefAction(bad),
        () => markReviewedAction(bad),
        () => deleteDebriefAction(bad),
        () => setDebriefStageAction(bad, c.stage.id),
        () => setDebriefStageAction(c.debriefId, bad),
        () => setOccurredAtAction(bad, "2026-11-03T12:00:00Z"),
      ];
      for (const call of calls) {
        const before = harness.requireUser;
        const result = await call();
        expect(result.ok).toBe(false);
        expect(harness.requireUser).toBe(before + 1);
      }
      expect(await decideSuggestionAction(bad, bad, "accept")).toEqual({ ok: false, code: "not_found", message: NOT_FOUND });
      // A bad decision value is refused too, and changes nothing.
      const row = c.suggestions[0]!;
      const refused = await decideSuggestionAction(c.debriefId, row.id, "approve" as never);
      expect(refused.ok).toBe(false);
      expect((await c.s.debriefSuggestion.getById(row.id))!.status).toBe(row.status);
    } finally {
      await c.close();
    }
  });

  it("saveDebriefAction with nothing filled returns 'Fill in the form or paste some text first.'", async () => {
    const c = await setup("empty@example.com");
    try {
      const result = await saveDebriefAction(c.oppId, undefined, formData({ form: "", text: "  ", stageId: c.stage.id }));
      expect(result).toEqual({ ok: false, code: "empty", message: "Fill in the form or paste some text first." });
      expect(harness.revalidated).toEqual([]);
    } finally {
      await c.close();
    }
  });

  it("saveDebriefAction saves, returns the debrief id, and revalidates the job page, the debrief page and Home", async () => {
    const c = await setup("save@example.com");
    try {
      const other = (await c.s.stage.listForOpportunity(c.oppId)).find((st) => st.kind === "hiring_manager")!;
      const result = await saveDebriefAction(
        c.oppId,
        undefined,
        formData({ form: JSON.stringify(FORM), text: "Notes from the call", stageId: other.id, formAbove: "true" }),
      );
      const data = expectOk(result);
      expect(data.slug).toBe(c.slug);
      expect(await c.s.debrief.getById(data.debriefId)).toMatchObject({ opportunityId: c.oppId });
      expect(harness.revalidated).toEqual(
        expect.arrayContaining([`/jobs/${c.slug}`, `/jobs/${c.slug}/debrief/${data.debriefId}`, "/"]),
      );
    } finally {
      await c.close();
    }
  });

  it("applyDebriefAction returns counts and skipped rows with their reason words", async () => {
    const c = await setup("apply@example.com");
    try {
      await decideGroup(c.s, c.debriefId, "asked");
      await decideGroup(c.s, c.debriefId, "follow_up");
      // Removing the stage the debrief points at leaves its stage notes row with nothing to write to.
      await decideGroup(c.s, c.debriefId, "outcome");
      const applied = expectOk(await applyDebriefAction(c.debriefId));
      expect(applied.counts.asked).toBe(1);
      expect(applied.counts.followUps).toBe(1);
      expect(applied.skipped).toEqual([]);
      expect(harness.revalidated).toEqual(expect.arrayContaining([`/jobs/${c.slug}`, `/jobs/${c.slug}/debrief/${c.debriefId}`, "/"]));

      const closed = await setup("apply-closed@example.com");
      try {
        await decideGroup(closed.s, closed.debriefId, "pipeline");
        const { closeOpportunity } = await import("@/lib/pipeline/close");
        expectOk(await closeOpportunity(closed.s, closed.oppId, "withdrawn"));
        const out = expectOk(await applyDebriefAction(closed.debriefId));
        expect(out.skipped.length).toBeGreaterThan(0);
        for (const row of out.skipped) {
          expect(row).toMatchObject({ code: "closed", reason: "the job is closed" });
        }
      } finally {
        await closed.close();
      }
    } finally {
      await c.close();
    }
  });

  it("another user's ids return not_found messages and change nothing", async () => {
    const mine = await setup("mine@example.com");
    try {
      const row = mine.suggestions[0]!;
      // Sign in as someone else against the same database.
      harness.userId = (await createTestUser(mine.db, "other@example.com")).id;
      const results = [
        await decideSuggestionAction(mine.debriefId, row.id, "reject"),
        await acceptGroupAction(mine.debriefId, "asked"),
        await editSuggestionAction(mine.debriefId, row.id, {}),
        await applyDebriefAction(mine.debriefId),
        await markReviewedAction(mine.debriefId),
        await setDebriefStageAction(mine.debriefId, mine.stage.id),
        await setOccurredAtAction(mine.debriefId, "2026-11-03T12:00:00Z"),
        await deleteDebriefAction(mine.debriefId),
      ];
      for (const result of results) expect(result).toEqual({ ok: false, code: "not_found", message: NOT_FOUND });
      expect(harness.revalidated).toEqual([]);

      harness.userId = mine.userId;
      expect((await mine.s.debriefSuggestion.getById(row.id))!.status).toBe(row.status);
      expect(await mine.s.debrief.getById(mine.debriefId)).not.toBeNull();
    } finally {
      await mine.close();
    }
  });

  it("another user's job, stage and suggestion ids change nothing", async () => {
    const c = await setup("scope@example.com");
    try {
      const other = await strangerIn(c, "stranger@example.com");
      const countFor = async () => (await other.s.debrief.listForOpportunity(other.oppId)).length;
      const mineBefore = (await c.s.debrief.listForOpportunity(c.oppId)).length;
      const otherBefore = await countFor();
      const rowBefore = c.suggestions[0]!;
      const theirsBefore = (await other.s.debriefSuggestion.getById(other.suggestion.id))!;

      // (a) saving into a job that belongs to someone else
      const intoTheirJob = await saveDebriefAction(other.oppId, undefined, formData({ text: "Notes", stageId: other.stage.id }));
      expect(intoTheirJob).toEqual({ ok: false, code: "not_found", message: "This job no longer exists." });

      // (b) a stage that belongs to someone else, on my own job and my own debrief
      const foreignStageSave = await saveDebriefAction(c.oppId, undefined, formData({ text: "Notes", stageId: other.stage.id }));
      expect(foreignStageSave).toEqual({ ok: false, code: "stage_not_found", message: "That interview no longer exists." });
      const foreignStageMove = await setDebriefStageAction(c.debriefId, other.stage.id);
      expect(foreignStageMove).toEqual({ ok: false, code: "stage_not_found", message: "That interview no longer exists." });

      // (c) my own debrief with someone else's suggestion
      const suggestionGone = { ok: false, code: "suggestion_gone", message: "This suggestion no longer exists." };
      expect(await decideSuggestionAction(c.debriefId, other.suggestion.id, "reject")).toEqual(suggestionGone);
      expect(await editSuggestionAction(c.debriefId, other.suggestion.id, {})).toEqual(suggestionGone);

      expect((await c.s.debrief.listForOpportunity(c.oppId)).length).toBe(mineBefore);
      expect(await countFor()).toBe(otherBefore);
      expect(await other.s.debriefSuggestion.getById(other.suggestion.id)).toEqual(theirsBefore);
      expect(await c.s.debriefSuggestion.getById(rowBefore.id)).toEqual(rowBefore);
      expect((await c.s.debrief.getById(c.debriefId))!.stageId).toBe(c.stage.id);
      expect(harness.revalidated).toEqual([]);
    } finally {
      await c.close();
    }
  });

  it("a superseded suggestion returns the suggestion message, not the debrief one", async () => {
    const c = await setup("superseded@example.com");
    try {
      const row = c.suggestions[0]!;
      await c.s.debriefSuggestion.update(row.id, { status: "superseded" });
      const gone = { ok: false, code: "suggestion_gone", message: "This suggestion no longer exists." };
      expect(await decideSuggestionAction(c.debriefId, row.id, "accept")).toEqual(gone);
      expect(await editSuggestionAction(c.debriefId, row.id, {})).toEqual(gone);
    } finally {
      await c.close();
    }
  });

  it("a suggestion that belongs to another debrief is not_found for this one", async () => {
    const c = await setup("cross@example.com");
    try {
      const second = (await c.s.stage.listForOpportunity(c.oppId)).find((st) => st.kind === "hiring_manager")!;
      const other = expectOk(await saveDebriefDocument(c.s, c.oppId, { stageId: second.id, form: FORM, text: null }));
      const foreign = (await c.s.debriefSuggestion.listForDebriefs([other.debriefId]))[0]!;
      expect(await decideSuggestionAction(c.debriefId, foreign.id, "reject")).toEqual({ ok: false, code: "suggestion_gone", message: "This suggestion no longer exists." });
      expect((await c.s.debriefSuggestion.getById(foreign.id))!.status).toBe(foreign.status);
      expect(foreign.status).toBe("accepted");
      expect(foreign.decidedAt).toEqual((await c.s.debriefSuggestion.getById(foreign.id))!.decidedAt);
    } finally {
      await c.close();
    }
  });

  it("decides, resets, reviews, restages and dates a debrief", async () => {
    const c = await setup("flow@example.com");
    try {
      const row = c.suggestions[0]!;
      expectOk(await decideSuggestionAction(c.debriefId, row.id, "accept"));
      expect((await c.s.debriefSuggestion.getById(row.id))!.status).toBe("accepted");
      expectOk(await decideSuggestionAction(c.debriefId, row.id, "reset"));
      expect((await c.s.debriefSuggestion.getById(row.id))!.status).toBe("pending");
      expectOk(await acceptGroupAction(c.debriefId, "follow_up"));
      expectOk(await markReviewedAction(c.debriefId));
      expect((await c.s.debrief.getById(c.debriefId))!.reviewedAt).not.toBeNull();
      expectOk(await setOccurredAtAction(c.debriefId, "2026-11-03T12:00:00.000Z"));
      expect((await c.s.debrief.getById(c.debriefId))!.occurredAt.toISOString()).toBe("2026-11-03T12:00:00.000Z");
      expect((await setOccurredAtAction(c.debriefId, "soon")).ok).toBe(false);
      expect((await setDebriefStageAction(c.debriefId, NIL)).ok).toBe(false);
    } finally {
      await c.close();
    }
  });

  it("deleteDebriefAction returns the job slug", async () => {
    const c = await setup("delete@example.com");
    try {
      const result = await deleteDebriefAction(c.debriefId);
      expect(expectOk(result)).toEqual({ slug: c.slug });
      expect(await c.s.debrief.getById(c.debriefId)).toBeNull();
      expect(harness.revalidated).toEqual(expect.arrayContaining([`/jobs/${c.slug}`, "/"]));
    } finally {
      await c.close();
    }
  });
});
