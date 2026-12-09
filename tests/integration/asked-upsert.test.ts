import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { upsertAsked, type AskedInput } from "@/lib/prep/asked";
import { expectFail, expectOk } from "../helpers/result";

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, "asked@example.com");
  const s = scoped(db, user.id);
  const created = expectOk(await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Designer" }));
  const stages = await s.stage.listForOpportunity(created.id);
  const debrief = await s.debrief.insert({ opportunityId: created.id, stageId: stages[0]!.id, artifactKey: "debrief-a", input: "form", occurredAt: new Date("2026-12-01T15:00:00Z") });
  const [suggestion] = await s.debriefSuggestion.insertMany([
    { debriefId: debrief.id, opportunityId: created.id, stageId: stages[0]!.id, position: 0, kind: "asked", analyzer: "form", payload: { v: 1 }, fingerprint: "0123456789abcdef" },
  ]);
  const input = (over: Partial<AskedInput> = {}): AskedInput => ({
    opportunityId: created.id,
    stageId: stages[0]!.id,
    debriefId: debrief.id,
    suggestionId: suggestion!.id,
    questionKey: "0123456789abcdef",
    askedText: "Tell me about yourself",
    outcome: "held",
    askedAt: new Date("2026-12-01T15:00:00Z"),
    ...over,
  });
  return { s, close, created, stages, input };
}

async function rows(s: Scoped, opportunityId: string) {
  return s.askedQuestion.listForOpportunity(opportunityId);
}

describe("upsertAsked", () => {
  it("inserts, then a second call for the same stage and key updates outcome and asked_at in place", async () => {
    const { s, close, created, input } = await setup();
    expectOk(await upsertAsked(s, input()));
    const later = new Date("2026-12-02T09:00:00Z");
    expectOk(await upsertAsked(s, input({ outcome: "wobbled", askedAt: later })));
    const all = await rows(s, created.id);
    expect(all).toHaveLength(1);
    expect(all[0]!.outcome).toBe("wobbled");
    expect(all[0]!.askedAt.getTime()).toBe(later.getTime());
    await close();
  });

  it("keeps a separate row for the same question in another stage", async () => {
    const { s, close, created, stages, input } = await setup();
    expectOk(await upsertAsked(s, input()));
    expectOk(await upsertAsked(s, input({ stageId: stages[1]!.id })));
    expect(await rows(s, created.id)).toHaveLength(2);
    await close();
  });

  it("a null stage fails with invalid and writes nothing, however often it is called", async () => {
    const { s, close, created, input } = await setup();
    expectFail(await upsertAsked(s, input({ stageId: null })), "invalid");
    expectFail(await upsertAsked(s, input({ stageId: null })), "invalid");
    expect(await rows(s, created.id)).toEqual([]);
    await close();
  });
});
