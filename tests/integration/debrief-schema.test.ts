import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { makeTestDb, createTestUser, seedOneOfEach, type SeededIds } from "../helpers/db";
import { scoped, type Scoped } from "@/lib/db/scoped";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db/client";
import { EVENT_KINDS } from "@/lib/pipeline/values";

const NOW = new Date("2026-12-01T15:00:00Z");

async function setup() {
  const { db, client, close } = await makeTestDb();
  const user = await createTestUser(db, `debrief-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  const ids = await seedOneOfEach(s);
  return { db, client, close, s, ids };
}

async function debriefFor(s: Scoped, ids: SeededIds, over: Partial<Parameters<Scoped["debrief"]["insert"]>[0]> = {}) {
  return s.debrief.insert({
    opportunityId: ids.opportunityId,
    stageId: ids.stageId,
    artifactKey: "debrief-northwind-recruiter",
    input: "form",
    occurredAt: NOW,
    ...over,
  });
}

function suggestion(debriefId: string, ids: SeededIds, over: Partial<Parameters<Scoped["debriefSuggestion"]["insertMany"]>[0][number]> = {}) {
  return {
    debriefId,
    opportunityId: ids.opportunityId,
    stageId: ids.stageId,
    position: 0,
    kind: "asked" as const,
    analyzer: "form" as const,
    payload: { v: 1 },
    fingerprint: "0123456789abcdef",
    ...over,
  };
}

async function rejects(db: Db, run: () => Promise<unknown>) {
  // PGlite wraps the driver error; the constraint name sits in the cause chain.
  let message = "";
  try {
    await run();
  } catch (error) {
    let e: unknown = error;
    while (e) {
      message += ` ${(e as Error).message ?? ""}`;
      e = (e as { cause?: unknown }).cause;
    }
  }
  void db;
  return message;
}

describe("debrief schema", () => {
  it("rejects a rating of 6, a malformed fingerprint, a quote of 241 characters and asked_text of 301", async () => {
    const { db, close, s, ids } = await setup();
    try {
      expect(await rejects(db, () => debriefFor(s, ids, { rating: 6 }))).toContain("debrief_rating_check");
      expect(await rejects(db, () => debriefFor(s, ids, { rating: 0 }))).toContain("debrief_rating_check");
      const d = await debriefFor(s, ids, { rating: 5 });
      expect(d.rating).toBe(5);

      expect(await rejects(db, () => s.debriefSuggestion.insertMany([suggestion(d.id, ids, { fingerprint: "XYZ" })]))).toContain(
        "debrief_suggestion_fingerprint_check",
      );
      expect(
        await rejects(db, () => s.debriefSuggestion.insertMany([suggestion(d.id, ids, { fingerprint: "0123456789ABCDEF" })])),
      ).toContain("debrief_suggestion_fingerprint_check");
      expect(await rejects(db, () => s.debriefSuggestion.insertMany([suggestion(d.id, ids, { quote: "q".repeat(241) })]))).toContain(
        "debrief_suggestion_quote_check",
      );
      const [ok] = await s.debriefSuggestion.insertMany([suggestion(d.id, ids, { quote: "q".repeat(240) })]);
      expect(ok.quote).toHaveLength(240);

      const base = { opportunityId: ids.opportunityId, stageId: ids.stageId, questionKey: "0123456789abcdef", outcome: "held" as const, askedAt: NOW };
      expect(await rejects(db, () => s.askedQuestion.upsert({ ...base, askedText: "a".repeat(301) }))).toContain("asked_question_text_check");
      const asked = await s.askedQuestion.upsert({ ...base, askedText: "a".repeat(300) });
      expect(asked.askedText).toHaveLength(300);
    } finally {
      await close();
    }
  });

  it("keeps one suggestion per (debrief_id, position) and one debrief per artifact_id", async () => {
    const { db, close, s, ids } = await setup();
    try {
      const d = await debriefFor(s, ids, { artifactId: ids.artifactId, artifactVersion: 1 });
      await s.debriefSuggestion.insertMany([suggestion(d.id, ids, { position: 0 })]);
      expect(await rejects(db, () => s.debriefSuggestion.insertMany([suggestion(d.id, ids, { position: 0 })]))).toContain(
        "debrief_suggestion_debrief_position_unique",
      );
      await s.debriefSuggestion.insertMany([suggestion(d.id, ids, { position: 1 })]);
      expect(await s.debriefSuggestion.maxPosition(d.id)).toBe(1);

      expect(await rejects(db, () => debriefFor(s, ids, { artifactId: ids.artifactId, artifactVersion: 1 }))).toContain("debrief_artifact_unique");
      // Several rows without an artifact are fine: they wait for a transcript.
      await debriefFor(s, ids, { input: "audio", status: "uploading" });
      await debriefFor(s, ids, { input: "audio", status: "uploading" });
    } finally {
      await close();
    }
  });

  it("keeps one asked_question per (opportunity, stage, question_key) and updates it through upsert", async () => {
    const { db, close, s, ids } = await setup();
    try {
      const first = await s.askedQuestion.upsert({
        opportunityId: ids.opportunityId,
        stageId: ids.stageId,
        questionKey: "0123456789abcdef",
        askedText: "Tell me about yourself",
        outcome: "wobbled",
        askedAt: NOW,
      });
      const later = new Date("2026-12-02T15:00:00Z");
      const second = await s.askedQuestion.upsert({
        opportunityId: ids.opportunityId,
        stageId: ids.stageId,
        questionKey: "0123456789abcdef",
        askedText: "Walk me through your background",
        outcome: "missed",
        askedAt: later,
      });
      const rows = await db.select().from(schema.askedQuestion);
      expect(rows).toHaveLength(1);
      expect(second.id).toBe(first.id);
      expect(rows[0].outcome).toBe("missed");
      expect(rows[0].askedText).toBe("Walk me through your background");
      expect(rows[0].askedAt.toISOString()).toBe(later.toISOString());
      expect(await s.askedQuestion.listForOpportunity(ids.opportunityId)).toHaveLength(1);

      // A different question in the same round is a second row.
      await s.askedQuestion.upsert({
        opportunityId: ids.opportunityId,
        stageId: ids.stageId,
        questionKey: "fedcba9876543210",
        askedText: "Why Northwind Traders?",
        outcome: "held",
        askedAt: NOW,
      });
      expect(await s.askedQuestion.listAll()).toHaveLength(2);
    } finally {
      await close();
    }
  });

  it("deletes debriefs, suggestions and asked rows with their job; sets stage_id to null when a stage goes", async () => {
    const { db, close, s, ids } = await setup();
    try {
      const d = await debriefFor(s, ids);
      const [sug] = await s.debriefSuggestion.insertMany([suggestion(d.id, ids)]);
      await s.askedQuestion.upsert({
        opportunityId: ids.opportunityId,
        stageId: ids.stageId,
        debriefId: d.id,
        suggestionId: sug.id,
        questionKey: "0123456789abcdef",
        askedText: "Tell me about yourself",
        outcome: "held",
        askedAt: NOW,
      });

      // The stage goes: references null out, rows stay (the opportunity points at it, so clear that first).
      await db.update(schema.opportunity).set({ currentStageId: null }).where(eq(schema.opportunity.id, ids.opportunityId));
      await db.delete(schema.stage).where(eq(schema.stage.id, ids.stageId));
      expect((await s.debrief.getById(d.id))?.stageId).toBeNull();
      expect((await s.debriefSuggestion.getById(sug.id))?.stageId).toBeNull();
      const [asked] = await s.askedQuestion.listAll();
      expect(asked.stageId).toBeNull();
      expect(asked.debriefId).toBe(d.id);

      // Deleting the debrief keeps the asked row but drops its links.
      expect(await s.debrief.remove(d.id)).toBe(true);
      expect(await s.debriefSuggestion.getById(sug.id)).toBeNull();
      const [kept] = await s.askedQuestion.listAll();
      expect(kept.debriefId).toBeNull();
      expect(kept.suggestionId).toBeNull();

      // The job goes: everything goes.
      const d2 = await debriefFor(s, ids, { stageId: null });
      await s.debriefSuggestion.insertMany([suggestion(d2.id, ids, { stageId: null })]);
      await db.delete(schema.opportunity).where(eq(schema.opportunity.id, ids.opportunityId));
      expect(await s.debrief.listAll()).toEqual([]);
      expect(await s.debriefSuggestion.listAll()).toEqual([]);
      expect(await s.askedQuestion.listAll()).toEqual([]);
    } finally {
      await close();
    }
  });

  it("accepts every EVENT_KINDS value in event.kind, including debrief_applied, and rejects 'bogus'", async () => {
    const { db, close, s, ids } = await setup();
    try {
      expect(EVENT_KINDS).toHaveLength(15);
      expect(EVENT_KINDS[EVENT_KINDS.length - 1]).toBe("debrief_applied");
      for (const kind of EVENT_KINDS) {
        await s.event.insert({ opportunityId: ids.opportunityId, kind });
      }
      expect(await rejects(db, () => s.event.insert({ opportunityId: ids.opportunityId, kind: "bogus" as never }))).toContain("event_kind_check");
    } finally {
      await close();
    }
  });

  it("supersedePendingForStage flips only pending rows of that stage, keeps keepDebriefId's rows, returns the count", async () => {
    const { db, close, s, ids } = await setup();
    try {
      const other = await s.stage.insert({ opportunityId: ids.opportunityId, kind: "recruiter_screen", label: "Recruiter screen", position: 1 });
      const old = await debriefFor(s, ids, { artifactKey: "debrief-a" });
      const keep = await debriefFor(s, ids, { artifactKey: "debrief-b" });
      const rows = await s.debriefSuggestion.insertMany([
        suggestion(old.id, ids, { position: 0, fingerprint: "aaaaaaaaaaaaaaaa" }),
        suggestion(old.id, ids, { position: 1, fingerprint: "bbbbbbbbbbbbbbbb" }),
        suggestion(old.id, ids, { position: 2, fingerprint: "cccccccccccccccc", status: "accepted" }),
        suggestion(old.id, ids, { position: 3, fingerprint: "dddddddddddddddd", stageId: other.id }),
        suggestion(keep.id, ids, { position: 0, fingerprint: "eeeeeeeeeeeeeeee" }),
      ]);
      const count = await s.debriefSuggestion.supersedePendingForStage(ids.opportunityId, ids.stageId, keep.id);
      expect(count).toBe(2);
      const after = await db.select().from(schema.debriefSuggestion);
      const status = (fp: string) => after.find((r) => r.fingerprint === fp)?.status;
      expect(status("aaaaaaaaaaaaaaaa")).toBe("superseded");
      expect(status("bbbbbbbbbbbbbbbb")).toBe("superseded");
      expect(status("cccccccccccccccc")).toBe("accepted");
      expect(status("dddddddddddddddd")).toBe("pending");
      expect(status("eeeeeeeeeeeeeeee")).toBe("pending");
      expect(rows).toHaveLength(5);

      // Without keepDebriefId every pending row of the stage goes.
      expect(await s.debriefSuggestion.supersedePendingForStage(ids.opportunityId, ids.stageId)).toBe(1);
      expect(await s.debriefSuggestion.supersedePendingForDebriefs([keep.id])).toBe(0);
      expect(await s.debriefSuggestion.supersedePendingForDebriefs([])).toBe(0);
    } finally {
      await close();
    }
  });

  it("reads decided fingerprints, orders suggestions by debrief then position, and finds documents", async () => {
    const { close, s, ids } = await setup();
    try {
      const first = await debriefFor(s, ids, { artifactKey: "debrief-a" });
      const second = await debriefFor(s, ids, { artifactKey: "debrief-a" });
      await s.debriefSuggestion.insertMany([
        suggestion(second.id, ids, { position: 0, fingerprint: "1111111111111111" }),
        suggestion(first.id, ids, { position: 1, fingerprint: "2222222222222222", status: "rejected" }),
        suggestion(first.id, ids, { position: 0, fingerprint: "3333333333333333", status: "accepted" }),
        suggestion(first.id, ids, { position: 2, fingerprint: "4444444444444444", status: "superseded" }),
      ]);
      const listed = await s.debriefSuggestion.listForDebriefs([second.id, first.id]);
      expect(listed.map((r) => r.fingerprint)).toEqual(["3333333333333333", "2222222222222222", "4444444444444444", "1111111111111111"]);
      expect([...(await s.debriefSuggestion.listDecidedFingerprints(ids.opportunityId))].sort()).toEqual([
        "2222222222222222",
        "3333333333333333",
      ]);
      expect(await s.debriefSuggestion.maxPosition(crypto.randomUUID())).toBe(-1);
      expect((await s.debrief.listForDocument(ids.opportunityId, "debrief-a")).map((r) => r.id)).toEqual([first.id, second.id]);
      expect(await s.debrief.lockForDocument(ids.opportunityId, "debrief-a")).toHaveLength(2);
      expect((await s.debrief.listForOpportunity(ids.opportunityId)).length).toBe(2);

      const open = await debriefFor(s, ids, { artifactKey: "debrief-b", input: "audio", status: "uploading" });
      expect((await s.debrief.findOpenForUpload(ids.opportunityId, "debrief-b"))?.id).toBe(open.id);
      expect(await s.debrief.findOpenForUpload(ids.opportunityId, "debrief-a")).toBeNull();
      await s.debrief.update(open.id, { status: "ready" });
      expect(await s.debrief.findOpenForUpload(ids.opportunityId, "debrief-b")).toBeNull();
      const linked = await debriefFor(s, ids, { artifactKey: "debrief-c", artifactId: ids.artifactId, artifactVersion: 1 });
      expect((await s.debrief.findByArtifactId(ids.artifactId))?.id).toBe(linked.id);
      expect((await s.artifact.getById(ids.artifactId))?.key).toBe("cv");
      expect(await s.artifact.getById(crypto.randomUUID())).toBeNull();
    } finally {
      await close();
    }
  });
});
