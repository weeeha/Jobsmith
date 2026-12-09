import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import * as schema from "@/lib/db/schema";
import { seedOpportunity } from "../helpers/opportunity-fixture";
import { deleteDebrief } from "@/lib/debrief/delete";
import { expectFail, expectOk } from "../helpers/result";

const AT = new Date("2026-12-01T12:00:00Z");

async function seedDebrief(db: Awaited<ReturnType<typeof makeTestDb>>["db"], email: string) {
  const user = await createTestUser(db, email);
  const s = scoped(db, user.id);
  const { id: oppId } = await seedOpportunity(s);
  const doc = (version: number) =>
    s.artifact.insert({
      opportunityId: oppId, companyId: null, stageId: null, key: "debrief-1", version, kind: "debrief", title: "Debrief",
      bodyMd: `v${version}`, contentHash: `h-${email}-${version}`, sourceHash: `h-${email}-${version}`, origin: "pushed",
    });
  const v1 = await doc(1);
  const v2 = await doc(2);
  const [d1] = await db.insert(schema.debrief)
    .values({ userId: user.id, opportunityId: oppId, artifactKey: "debrief-1", artifactId: v1.id, artifactVersion: 1, input: "text", occurredAt: AT }).returning();
  const [d2] = await db.insert(schema.debrief)
    .values({ userId: user.id, opportunityId: oppId, artifactKey: "debrief-1", artifactId: v2.id, artifactVersion: 2, input: "text", occurredAt: AT }).returning();
  const [suggestion] = await db.insert(schema.debriefSuggestion)
    .values({ userId: user.id, debriefId: d2!.id, opportunityId: oppId, position: 0, kind: "asked", analyzer: "parser", payload: {}, fingerprint: "0123456789abcdef" }).returning();
  const [asked] = await db.insert(schema.askedQuestion)
    .values({ userId: user.id, opportunityId: oppId, debriefId: d2!.id, suggestionId: suggestion!.id, questionKey: "q1", askedText: "Why us?", outcome: "held", askedAt: AT }).returning();
  return { s, oppId, d1: d1!, d2: d2!, suggestion: suggestion!, asked: asked! };
}

describe("deleteDebrief", () => {
  it("removes every version, the debrief rows and suggestions, and keeps asked_question rows with debrief_id null", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await seedDebrief(db, "del-a@example.com");
      // Rows that must survive: a second user's whole set.
      const b = await seedDebrief(db, "del-b@example.com");

      // Deleting through the older row still removes the whole document.
      const out = expectOk(await deleteDebrief(a.s, a.oppId, a.d1.id));
      expect(out.versions).toBe(2);

      expect(await a.s.artifact.listVersions({ opportunityId: a.oppId }, "debrief-1")).toHaveLength(0);
      expect(await db.select().from(schema.debrief).where(eq(schema.debrief.id, a.d1.id))).toHaveLength(0);
      expect(await db.select().from(schema.debrief).where(eq(schema.debrief.id, a.d2.id))).toHaveLength(0);
      expect(await db.select().from(schema.debriefSuggestion).where(eq(schema.debriefSuggestion.id, a.suggestion.id))).toHaveLength(0);
      const [kept] = await db.select().from(schema.askedQuestion).where(eq(schema.askedQuestion.id, a.asked.id));
      expect(kept).toBeDefined();
      expect(kept!.debriefId).toBeNull();
      expect(kept!.suggestionId).toBeNull();

      expect(await b.s.artifact.listVersions({ opportunityId: b.oppId }, "debrief-1")).toHaveLength(2);
      expect(await db.select().from(schema.debrief).where(eq(schema.debrief.id, b.d2.id))).toHaveLength(1);
      expect(await db.select().from(schema.debriefSuggestion).where(eq(schema.debriefSuggestion.id, b.suggestion.id))).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("removes a debrief row whose document has no versions left", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "del-orphan@example.com");
      const s = scoped(db, user.id);
      const { id: oppId } = await seedOpportunity(s);
      const [row] = await db.insert(schema.debrief)
        .values({ userId: user.id, opportunityId: oppId, artifactKey: "debrief-9", input: "audio", status: "uploading", occurredAt: AT }).returning();
      const out = expectOk(await deleteDebrief(s, oppId, row!.id));
      expect(out.versions).toBe(0);
      expect(await db.select().from(schema.debrief).where(eq(schema.debrief.id, row!.id))).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("deleteDebrief of another user's debrief is not_found", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await seedDebrief(db, "del-own@example.com");
      const b = await seedDebrief(db, "del-other@example.com");
      expectFail(await deleteDebrief(a.s, b.oppId, b.d2.id), "not_found");
      expectFail(await deleteDebrief(a.s, a.oppId, b.d2.id), "not_found");
      // A debrief of this user under a different job id is not found either.
      expectFail(await deleteDebrief(a.s, b.oppId, a.d2.id), "not_found");
      expect(await b.s.artifact.listVersions({ opportunityId: b.oppId }, "debrief-1")).toHaveLength(2);
      expect(await a.s.artifact.listVersions({ opportunityId: a.oppId }, "debrief-1")).toHaveLength(2);
    } finally {
      await close();
    }
  });
});
