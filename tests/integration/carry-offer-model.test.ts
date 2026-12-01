import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { upsertArtifacts } from "@/lib/artifacts/upsert";
import { saveArtifactEdit } from "@/lib/artifacts/edit";
import { loadComparison } from "@/lib/compare/load";
import { carryOfferFor } from "@/lib/compare/carry-offer";
import { expectOk } from "../helpers/result";

const V1 = "# CV\n- Alpha\n- Bravo\n- Charlie\n- Delta\n";
const day = (n: number) => new Date(`2026-03-${String(n).padStart(2, "0")}T00:00:00Z`);

async function setup(email: string) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, email);
  const s = scoped(db, user.id);
  const created = expectOk(await createOpportunity(s, { companyName: "Northwind Labs", roleTitle: "Designer" }));
  const scope = { opportunityId: created.id };
  const push = (bodyMd: string, n: number, origin: "pushed" | "pasted" = "pushed") =>
    upsertArtifacts(s, created.id, [{ key: "cv", kind: "cv", title: "CV", scope: "opportunity", stage: null, bodyMd }], { origin, now: day(n) });
  const edit = async (bodyMd: string, version: number, n: number) =>
    expectOk(await saveArtifactEdit(s, created.id, { scope: "opportunity", key: "cv" }, bodyMd, version, day(n)));
  return { s, scope, push, edit, close };
}

describe("the carry offer built from a loaded comparison", () => {
  it("offers a clean merge with the two content hashes when a was edited and b was pushed after", async () => {
    const { s, scope, push, edit, close } = await setup("offer1@example.com");
    try {
      await push(V1, 1);
      await edit(V1.replace("Alpha", "Alpha mine"), 1, 2);
      await push(V1.replace("Delta", "Delta new"), 3);
      const comparison = expectOk(await loadComparison(s, scope, "cv", { a: 1, b: 2 }));
      const offer = carryOfferFor(comparison);
      expect(offer).not.toBeNull();
      expect(offer?.model.mode).toBe("three_way");
      expect(offer?.model.summary).toBe("1 of your edits applies cleanly. Nothing needs a choice.");
      expect([offer?.fromVersion, offer?.ontoVersion]).toEqual([1, 2]);
      expect(offer?.fromHash).toBe(comparison.a.contentHash);
      expect(offer?.ontoHash).toBe(comparison.b.contentHash);
      expect(comparison.a.sourceBodyMd).toBe(V1.trimEnd());
    } finally {
      await close();
    }
  });

  it("one conflict when both sides changed one bullet", async () => {
    const { s, scope, push, edit, close } = await setup("offer2@example.com");
    try {
      await push(V1, 1);
      await edit(V1.replace("Alpha", "Alpha mine"), 1, 2);
      await push(V1.replace("Alpha", "Alpha theirs"), 3);
      const offer = carryOfferFor(expectOk(await loadComparison(s, scope, "cv", { a: 1, b: 2 })));
      expect(offer?.model.open).toBe(1);
      expect(offer?.model.summary).toBe("0 of your edits apply cleanly. 1 needs a choice.");
    } finally {
      await close();
    }
  });

  it("no offer without an edit on a, when b is not the latest, or when b was saved in the editor", async () => {
    const { s, scope, push, edit, close } = await setup("offer3@example.com");
    try {
      await push(V1, 1);
      await push(V1.replace("Delta", "Delta new"), 2);
      expect(carryOfferFor(expectOk(await loadComparison(s, scope, "cv", { a: 1, b: 2 })))).toBeNull();

      await edit(V1.replace("Delta", "Delta new").replace("Alpha", "Alpha mine"), 2, 3);
      // Version 2 now holds an edit and is the latest, so there is no newer b to carry onto.
      expect(carryOfferFor(expectOk(await loadComparison(s, scope, "cv", { a: 1, b: 2 })))).toBeNull();

      await push(V1.replace("Delta", "Delta newer"), 4);
      expect(carryOfferFor(expectOk(await loadComparison(s, scope, "cv", { a: 2, b: 3 })))).not.toBeNull();
      expect(carryOfferFor(expectOk(await loadComparison(s, scope, "cv", { a: 1, b: 2 })))).toBeNull();
    } finally {
      await close();
    }
  });

  it("a pasted b is offered the carry", async () => {
    const { s, scope, push, edit, close } = await setup("offer4@example.com");
    try {
      await push(V1, 1);
      await edit(V1.replace("Alpha", "Alpha mine"), 1, 2);
      await push(V1.replace("Delta", "Delta new"), 3, "pasted");
      expect(carryOfferFor(expectOk(await loadComparison(s, scope, "cv", { a: 1, b: 2 })))).not.toBeNull();
    } finally {
      await close();
    }
  });
});
