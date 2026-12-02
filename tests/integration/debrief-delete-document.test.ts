import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped, type Scoped } from "@/lib/db/scoped";
import * as schema from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { seedOpportunity } from "../helpers/opportunity-fixture";
import { deleteDebriefDocument } from "@/lib/artifacts/delete-debrief";
import { expectFail, expectOk } from "../helpers/result";

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, "delete@example.com");
  const s = scoped(db, user.id);
  const { id } = await seedOpportunity(s);
  return { s, db, close, oppId: id };
}

function pushDoc(s: Scoped, opportunityId: string, key: string, version: number, kind: "debrief" | "question_bank") {
  return s.artifact.insert({
    opportunityId, companyId: null, stageId: null, key, version, kind, title: key, bodyMd: "x",
    contentHash: `h-${key}-${version}`, sourceHash: `h-${key}-${version}`, origin: "pushed",
  });
}

describe("deleteDebriefDocument", () => {
  it("removes every version of a debrief key and refuses a question bank with not_debrief", async () => {
    const { s, close, oppId } = await setup();
    try {
      await pushDoc(s, oppId, "debrief-1", 1, "debrief");
      await pushDoc(s, oppId, "debrief-1", 2, "debrief");
      await pushDoc(s, oppId, "bank", 1, "question_bank");

      expectFail(await s.transaction((tx) => deleteDebriefDocument(tx, oppId, "bank")), "not_debrief");
      expect(await s.artifact.listVersions({ opportunityId: oppId }, "bank")).toHaveLength(1);

      const out = expectOk(await s.transaction((tx) => deleteDebriefDocument(tx, oppId, "debrief-1")));
      expect(out.versions).toBe(2);
      expect(await s.artifact.listVersions({ opportunityId: oppId }, "debrief-1")).toHaveLength(0);
      expect(await s.artifact.listVersions({ opportunityId: oppId }, "bank")).toHaveLength(1);

      expectFail(await s.transaction((tx) => deleteDebriefDocument(tx, oppId, "debrief-1")), "not_found");
    } finally {
      await close();
    }
  });

  it("deleting debrief versions leaves no speak_item rows behind", async () => {
    const { s, close, oppId } = await setup();
    try {
      const doc = await pushDoc(s, oppId, "debrief-1", 1, "debrief");
      await s.speakItem.replaceForArtifactKey(oppId, "debrief-1", [
        { opportunityId: oppId, artifactId: doc.id, artifactKey: "debrief-1", artifactVersion: 1, kind: "word", groupName: null, position: 0, text: "suite", detail: null, note: null, itemKey: "word:suite" },
      ]);
      // The row the assertion must be able to catch: it exists before the delete.
      expect(await s.speakItem.listAll()).toHaveLength(1);

      expectOk(await s.transaction((tx) => deleteDebriefDocument(tx, oppId, "debrief-1")));
      expect(await s.speakItem.listAll()).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("refuses a key whose versions are not all debriefs and removes nothing", async () => {
    const { s, close, oppId } = await setup();
    try {
      await pushDoc(s, oppId, "mixed", 1, "question_bank");
      await pushDoc(s, oppId, "mixed", 2, "debrief");
      expectFail(await s.transaction((tx) => deleteDebriefDocument(tx, oppId, "mixed")), "not_debrief");
      expect(await s.artifact.listVersions({ opportunityId: oppId }, "mixed")).toHaveLength(2);
    } finally {
      await close();
    }
  });

  it("keeps asked_question rows, with debrief and suggestion links cleared", async () => {
    const { s, db, close, oppId } = await setup();
    try {
      const doc = await pushDoc(s, oppId, "debrief-1", 1, "debrief");
      const [debrief] = await db
        .insert(schema.debrief)
        .values({ userId: s.userId, opportunityId: oppId, artifactKey: "debrief-1", artifactId: doc.id, artifactVersion: 1, input: "text", occurredAt: new Date("2026-12-01T12:00:00Z") })
        .returning();
      const [suggestion] = await db
        .insert(schema.debriefSuggestion)
        .values({ userId: s.userId, debriefId: debrief!.id, opportunityId: oppId, position: 0, kind: "asked", analyzer: "parser", payload: {}, fingerprint: "0123456789abcdef" })
        .returning();
      const [asked] = await db
        .insert(schema.askedQuestion)
        .values({ userId: s.userId, opportunityId: oppId, debriefId: debrief!.id, suggestionId: suggestion!.id, questionKey: "q1", askedText: "Why us?", outcome: "held", askedAt: new Date("2026-12-01T12:00:00Z") })
        .returning();

      expectOk(await s.transaction((tx) => deleteDebriefDocument(tx, oppId, "debrief-1")));

      expect(await db.select().from(schema.debrief).where(eq(schema.debrief.id, debrief!.id))).toHaveLength(0);
      expect(await db.select().from(schema.debriefSuggestion).where(eq(schema.debriefSuggestion.id, suggestion!.id))).toHaveLength(0);
      const [kept] = await db.select().from(schema.askedQuestion).where(eq(schema.askedQuestion.id, asked!.id));
      expect(kept).toBeDefined();
      expect(kept!.debriefId).toBeNull();
      expect(kept!.suggestionId).toBeNull();
    } finally {
      await close();
    }
  });
});
