import { describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import type { Scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { upsertArtifacts } from "@/lib/artifacts/upsert";
import { saveArtifactEdit } from "@/lib/artifacts/edit";
import { markArtifactSent } from "@/lib/artifacts/sent";
import { normalizeBody } from "@/lib/artifacts/normalize";
import { carryEditsForward } from "@/lib/artifacts/carry";
import { expectOk, expectFail } from "../helpers/result";

const V1 = "# CV\n- Alpha\n- Bravo\n- Charlie\n- Delta\n- Echo\n- Foxtrot\n";
const day = (n: number) => new Date(`2026-03-${String(n).padStart(2, "0")}T00:00:00Z`);

async function setup(email: string) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, email);
  const s = scoped(db, user.id);
  const created = expectOk(await createOpportunity(s, { companyName: "Northwind Labs", roleTitle: "Designer" }));
  return { s, db, user, close, opportunityId: created.id };
}

function push(s: Scoped, opportunityId: string, body: string, n: number, origin: "pushed" | "generated" = "pushed") {
  return upsertArtifacts(s, opportunityId, [{ key: "cv", kind: "cv", title: null, scope: "opportunity", stage: null, bodyMd: body }], {
    origin,
    now: day(n),
  });
}

async function hashes(s: Scoped, opportunityId: string, a: number, b: number) {
  const from = (await s.artifact.getVersion({ opportunityId }, "cv", a))!;
  const onto = (await s.artifact.getVersion({ opportunityId }, "cv", b))!;
  return { fromHash: from.contentHash, ontoHash: onto.contentHash };
}

async function input(s: Scoped, opportunityId: string, a: number, b: number, choices = {}) {
  return { fromVersion: a, ontoVersion: b, choices, ...(await hashes(s, opportunityId, a, b)) };
}

// v1 pushed, bullet A edited, v2 pushed with bullet C changed.
async function editedThenPushed(email: string) {
  const ctx = await setup(email);
  const { s, opportunityId } = ctx;
  await push(s, opportunityId, V1, 1);
  expectOk(await saveArtifactEdit(s, opportunityId, { scope: "opportunity", key: "cv" }, V1.replace("Alpha", "Alpha mine"), 1, day(2)));
  const v2 = V1.replace("Charlie", "Charlie new");
  await push(s, opportunityId, v2, 3);
  return { ...ctx, v2 };
}

describe("carryEditsForward", () => {
  it("carries a clean edit onto the pushed version as one in-place edit holding both changes", async () => {
    const { s, close, opportunityId } = await editedThenPushed("carry1@example.com");
    try {
      const out = expectOk(await carryEditsForward(s, { opportunityId }, "cv", await input(s, opportunityId, 1, 2), day(4)));
      expect(out).toEqual({ status: "edited", version: 2, mode: "three_way" });
      const row = (await s.artifact.getVersion({ opportunityId }, "cv", 2))!;
      expect(row.bodyMd).toContain("Alpha mine");
      expect(row.bodyMd).toContain("Charlie new");
      expect(await s.artifact.listVersions({ opportunityId }, "cv")).toHaveLength(2);
    } finally {
      await close();
    }
  });

  it("keeps the pushed text of v2 as its base", async () => {
    const { s, close, opportunityId, v2 } = await editedThenPushed("carry2@example.com");
    try {
      expectOk(await carryEditsForward(s, { opportunityId }, "cv", await input(s, opportunityId, 1, 2), day(4)));
      const row = (await s.artifact.getVersion({ opportunityId }, "cv", 2))!;
      expect(row.sourceBodyMd).toBe(normalizeBody(v2));
    } finally {
      await close();
    }
  });

  it("carries the same edits forward again onto a later push, base v2's pushed text", async () => {
    const { s, close, opportunityId } = await editedThenPushed("carry3@example.com");
    try {
      expectOk(await carryEditsForward(s, { opportunityId }, "cv", await input(s, opportunityId, 1, 2), day(4)));
      const v3 = V1.replace("Charlie", "Charlie new").replace("Echo", "Echo newer");
      await push(s, opportunityId, v3, 5);
      const out = expectOk(await carryEditsForward(s, { opportunityId }, "cv", await input(s, opportunityId, 2, 3), day(6)));
      expect(out).toEqual({ status: "edited", version: 3, mode: "three_way" });
      const row = (await s.artifact.getVersion({ opportunityId }, "cv", 3))!;
      expect(row.bodyMd).toContain("Alpha mine");
      expect(row.bodyMd).toContain("Echo newer");
      expect(row.sourceBodyMd).toBe(normalizeBody(v3));
    } finally {
      await close();
    }
  });

  async function conflicted(email: string) {
    const ctx = await setup(email);
    const { s, opportunityId } = ctx;
    await push(s, opportunityId, V1, 1);
    expectOk(await saveArtifactEdit(s, opportunityId, { scope: "opportunity", key: "cv" }, V1.replace("Alpha", "Alpha mine"), 1, day(2)));
    await push(s, opportunityId, V1.replace("Alpha", "Alpha theirs"), 3);
    return ctx;
  }

  it("a bullet changed on both sides is unresolved without a choice and writes nothing, and 'mine' saves my text", async () => {
    const { s, close, opportunityId } = await conflicted("carry4@example.com");
    try {
      const before = (await s.artifact.getVersion({ opportunityId }, "cv", 2))!;
      expectFail(await carryEditsForward(s, { opportunityId }, "cv", await input(s, opportunityId, 1, 2), day(4)), "unresolved");
      const unchanged = (await s.artifact.getVersion({ opportunityId }, "cv", 2))!;
      expect(unchanged.bodyMd).toBe(before.bodyMd);
      expect(unchanged.sourceBodyMd).toBeNull();

      const out = expectOk(await carryEditsForward(s, { opportunityId }, "cv", await input(s, opportunityId, 1, 2, { 1: "mine" }), day(4)));
      expect(out.status).toBe("edited");
      expect((await s.artifact.getVersion({ opportunityId }, "cv", 2))!.bodyMd).toContain("Alpha mine");
    } finally {
      await close();
    }
  });

  it("'theirs' for the only conflict leaves v2's body as it was: unchanged, no new version", async () => {
    const { s, close, opportunityId } = await conflicted("carry5@example.com");
    try {
      const out = expectOk(await carryEditsForward(s, { opportunityId }, "cv", await input(s, opportunityId, 1, 2, { 1: "theirs" }), day(4)));
      expect(out).toEqual({ status: "unchanged", version: 2, mode: "three_way" });
      expect(await s.artifact.listVersions({ opportunityId }, "cv")).toHaveLength(2);
    } finally {
      await close();
    }
  });

  it("a written choice saves the written text", async () => {
    const { s, close, opportunityId } = await conflicted("carry6@example.com");
    try {
      expectOk(await carryEditsForward(s, { opportunityId }, "cv", await input(s, opportunityId, 1, 2, { 1: { write: "- Alpha by hand" } }), day(4)));
      const row = (await s.artifact.getVersion({ opportunityId }, "cv", 2))!;
      expect(row.bodyMd).toContain("- Alpha by hand");
      expect(row.bodyMd).not.toContain("Alpha mine");
    } finally {
      await close();
    }
  });

  it("returns stale when a's hash moved, when v2's hash moved, and when a newer v3 exists", async () => {
    const one = await editedThenPushed("carry7a@example.com");
    try {
      const stale = await input(one.s, one.opportunityId, 1, 2);
      expectOk(await saveArtifactEdit(one.s, one.opportunityId, { scope: "opportunity", key: "cv" }, V1.replace("Alpha", "Alpha again"), 1, day(4)));
      expectFail(await carryEditsForward(one.s, { opportunityId: one.opportunityId }, "cv", stale, day(5)), "stale");
    } finally {
      await one.close();
    }

    const two = await editedThenPushed("carry7b@example.com");
    try {
      const stale = await input(two.s, two.opportunityId, 1, 2);
      expectOk(await saveArtifactEdit(two.s, two.opportunityId, { scope: "opportunity", key: "cv" }, two.v2 + "- Golf\n", 2, day(4)));
      expectFail(await carryEditsForward(two.s, { opportunityId: two.opportunityId }, "cv", stale, day(5)), "stale");
    } finally {
      await two.close();
    }

    const three = await editedThenPushed("carry7c@example.com");
    try {
      const stale = await input(three.s, three.opportunityId, 1, 2);
      await push(three.s, three.opportunityId, V1.replace("Delta", "Delta v3"), 5);
      expectFail(await carryEditsForward(three.s, { opportunityId: three.opportunityId }, "cv", stale, day(6)), "stale");
    } finally {
      await three.close();
    }
  });

  it("forks v3 when v2 was marked sent in the meantime, with v2's body as the base", async () => {
    const { s, close, opportunityId, v2 } = await editedThenPushed("carry8@example.com");
    try {
      expectOk(await markArtifactSent(s, opportunityId, "cv", 2, day(4)));
      const out = expectOk(await carryEditsForward(s, { opportunityId }, "cv", await input(s, opportunityId, 1, 2), day(5)));
      expect(out).toEqual({ status: "versioned", version: 3, mode: "three_way" });
      const v3 = (await s.artifact.getVersion({ opportunityId }, "cv", 3))!;
      expect(v3.sourceBodyMd).toBe(normalizeBody(v2));
      expect(v3.bodyMd).toContain("Alpha mine");
    } finally {
      await close();
    }
  });

  it("uses two_way mode with no base on a, every pair defaulting to the new text, and choices override", async () => {
    const { s, close, opportunityId } = await setup("carry9@example.com");
    try {
      await push(s, opportunityId, V1, 1);
      const v1 = (await s.artifact.getVersion({ opportunityId }, "cv", 1))!;
      // An edit made before Milestone 20: edited, but with no saved original.
      await s.transaction((tx) => tx.artifact.update(v1.id, { bodyMd: V1.replace("Alpha", "Alpha mine"), editedAt: day(2) }));
      await push(s, opportunityId, V1.replace("Alpha", "Alpha theirs"), 3);

      const def = expectOk(await carryEditsForward(s, { opportunityId }, "cv", await input(s, opportunityId, 1, 2), day(4)));
      expect(def).toEqual({ status: "unchanged", version: 2, mode: "two_way" });

      const mine = expectOk(await carryEditsForward(s, { opportunityId }, "cv", await input(s, opportunityId, 1, 2, { 1: "mine" }), day(4)));
      expect(mine.status).toBe("edited");
      expect((await s.artifact.getVersion({ opportunityId }, "cv", 2))!.bodyMd).toContain("Alpha mine");
    } finally {
      await close();
    }
  });

  it("works after a Hosted regenerate: v2 inserted with origin generated", async () => {
    const { s, close, opportunityId } = await setup("carry10@example.com");
    try {
      await push(s, opportunityId, V1, 1);
      expectOk(await saveArtifactEdit(s, opportunityId, { scope: "opportunity", key: "cv" }, V1.replace("Alpha", "Alpha mine"), 1, day(2)));
      await push(s, opportunityId, V1.replace("Charlie", "Charlie new"), 3, "generated");
      const out = expectOk(await carryEditsForward(s, { opportunityId }, "cv", await input(s, opportunityId, 1, 2), day(4)));
      expect(out).toEqual({ status: "edited", version: 2, mode: "three_way" });
      const row = (await s.artifact.getVersion({ opportunityId }, "cv", 2))!;
      expect(row.origin).toBe("generated");
      expect(row.bodyMd).toContain("Alpha mine");
    } finally {
      await close();
    }
  });

  it("works for a company-scoped document with a { companyId } scope", async () => {
    const { s, close, opportunityId } = await setup("carry11@example.com");
    try {
      const companyId = (await s.opportunity.getById(opportunityId))!.companyId;
      const recon = (body: string, n: number) =>
        upsertArtifacts(s, opportunityId, [{ key: "recon", kind: "research", title: null, scope: "company", stage: null, bodyMd: body }], {
          origin: "pushed",
          now: day(n),
        });
      const base = "# Recon\n- One\n- Two\n- Three\n- Four\n- Five\n";
      await recon(base, 1);
      expectOk(await saveArtifactEdit(s, opportunityId, { scope: "company", key: "recon" }, base.replace("One", "One mine"), 1, day(2)));
      await recon(base.replace("Five", "Five new"), 3);
      const v1 = (await s.artifact.getVersion({ companyId }, "recon", 1))!;
      const v2 = (await s.artifact.getVersion({ companyId }, "recon", 2))!;
      const out = expectOk(
        await carryEditsForward(s, { companyId }, "recon", {
          fromVersion: 1,
          ontoVersion: 2,
          fromHash: v1.contentHash,
          ontoHash: v2.contentHash,
          choices: {},
        }, day(4)),
      );
      expect(out).toEqual({ status: "edited", version: 2, mode: "three_way" });
      const row = (await s.artifact.getVersion({ companyId }, "recon", 2))!;
      expect(row.bodyMd).toContain("One mine");
      expect(row.bodyMd).toContain("Five new");
    } finally {
      await close();
    }
  });

  it("is not_offered when a has no edit, or ontoVersion is not the latest", async () => {
    const { s, close, opportunityId } = await setup("carry12@example.com");
    try {
      await push(s, opportunityId, V1, 1);
      await push(s, opportunityId, V1.replace("Charlie", "Charlie new"), 2);
      expectFail(await carryEditsForward(s, { opportunityId }, "cv", await input(s, opportunityId, 1, 2), day(3)), "not_offered");
    } finally {
      await close();
    }
  });

  it("returns artifact_not_found for a document in another user's scope", async () => {
    const { s, db, close, opportunityId } = await editedThenPushed("carry13@example.com");
    try {
      const other = scoped(db, (await createTestUser(db, "carry13b@example.com")).id);
      const data = await input(s, opportunityId, 1, 2);
      const result = await carryEditsForward(other, { opportunityId }, "cv", data, day(4));
      expect(result.ok).toBe(false);
      if (!result.ok) expect(["not_found", "artifact_not_found"]).toContain(result.code);
      expectFail(await carryEditsForward(s, { opportunityId }, "nope", data, day(4)), "artifact_not_found");
    } finally {
      await close();
    }
  });

  it("writes nothing on stale or unresolved: the database holds the same rows", async () => {
    const { s, close, opportunityId } = await conflicted2("carry14@example.com");
    try {
      const before = await s.artifact.listVersions({ opportunityId }, "cv");
      expectFail(await carryEditsForward(s, { opportunityId }, "cv", await input(s, opportunityId, 1, 2), day(4)), "unresolved");
      expectFail(await carryEditsForward(s, { opportunityId }, "cv", { ...(await input(s, opportunityId, 1, 2)), fromHash: "x" }, day(4)), "stale");
      expect(await s.artifact.listVersions({ opportunityId }, "cv")).toEqual(before);
    } finally {
      await close();
    }
  });

  it("the [carry] log line holds ids, mode and counts and none of the document text", async () => {
    const { s, close, opportunityId } = await editedThenPushed("carry15@example.com");
    const spy = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      expectOk(await carryEditsForward(s, { opportunityId }, "cv", await input(s, opportunityId, 1, 2), day(4)));
      const lines = spy.mock.calls.filter((c) => c[0] === "[carry]");
      expect(lines).toHaveLength(1);
      const text = String(lines[0][1]);
      expect(JSON.parse(text)).toMatchObject({ mode: "three_way", status: "edited" });
      for (const word of ["Alpha", "Charlie", "Northwind", "Designer", "CV"]) expect(text).not.toContain(word);
    } finally {
      spy.mockRestore();
      await close();
    }
  });
});

async function conflicted2(email: string) {
  const ctx = await setup(email);
  const { s, opportunityId } = ctx;
  await push(s, opportunityId, V1, 1);
  expectOk(await saveArtifactEdit(s, opportunityId, { scope: "opportunity", key: "cv" }, V1.replace("Alpha", "Alpha mine"), 1, day(2)));
  await push(s, opportunityId, V1.replace("Alpha", "Alpha theirs"), 3);
  return ctx;
}
