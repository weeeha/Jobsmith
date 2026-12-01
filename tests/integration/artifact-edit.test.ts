import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { upsertArtifacts } from "@/lib/artifacts/upsert";
import { saveArtifactEdit, saveEditInScope } from "@/lib/artifacts/edit";
import { pasteArtifact } from "@/lib/artifacts/paste";
import { expectOk, expectFail } from "../helpers/result";

// markArtifactSent is imported dynamically inside the one test that needs
// it, same reason as artifact-upsert.test.ts above: a missing dynamic import
// target fails only that test, not the whole file at load time.

async function setup(email: string) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, email);
  const s = scoped(db, user.id);
  const created = expectOk(await createOpportunity(s, { companyName: "Northwind Labs", roleTitle: "Designer" }));
  await upsertArtifacts(
    s,
    created.id,
    [{ key: "cv", kind: "cv", title: "Kept title", scope: "opportunity", stage: null, bodyMd: "# CV\nOriginal" }],
    { origin: "pushed", now: new Date("2026-01-01T00:00:00Z") },
  );
  return { s, close, opportunityId: created.id };
}

describe("saveArtifactEdit", () => {
  it("edits the latest version in place when it is not sent", async () => {
    const { s, close, opportunityId } = await setup("edit1@example.com");
    try {
      const result = expectOk(
        await saveArtifactEdit(s, opportunityId, { scope: "opportunity", key: "cv" }, "# CV\nEdited", 1, new Date("2026-01-02T00:00:00Z")),
      );
      expect(result).toEqual({ status: "edited", version: 1, title: "Kept title" });
      const versions = await s.artifact.listVersions({ opportunityId }, "cv");
      expect(versions).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("versions instead of editing in place once the latest is sent, and keeps its own metadata", async () => {
    const { s, close, opportunityId } = await setup("edit2@example.com");
    try {
      const { markArtifactSent } = await import("@/lib/artifacts/sent");
      await markArtifactSent(s, opportunityId, "cv", 1, new Date("2026-01-02T00:00:00Z"));
      const result = expectOk(
        await saveArtifactEdit(s, opportunityId, { scope: "opportunity", key: "cv" }, "# CV\nEdited after sent", 1, new Date("2026-01-03T00:00:00Z")),
      );
      expect(result).toEqual({ status: "versioned", version: 2, title: "Kept title" });
      const v2 = await s.artifact.getVersion({ opportunityId }, "cv", 2);
      expect(v2?.title).toBe("Kept title");
      expect(v2?.sentAt).toBeNull();
    } finally {
      await close();
    }
  });

  it("an unchanged body is unchanged and writes nothing", async () => {
    const { s, close, opportunityId } = await setup("edit3@example.com");
    try {
      const before = await s.artifact.getLatest({ opportunityId }, "cv");
      const result = expectOk(await saveArtifactEdit(s, opportunityId, { scope: "opportunity", key: "cv" }, "# CV\nOriginal", 1, new Date("2026-01-02T00:00:00Z")));
      expect(result.status).toBe("unchanged");
      const after = await s.artifact.getLatest({ opportunityId }, "cv");
      expect(after?.updatedAt.toISOString()).toBe(before?.updatedAt.toISOString());
    } finally {
      await close();
    }
  });

  it("rejects a blank or oversize body with invalid", async () => {
    const { s, close, opportunityId } = await setup("edit4@example.com");
    try {
      expectFail(await saveArtifactEdit(s, opportunityId, { scope: "opportunity", key: "cv" }, "   ", 1), "invalid");
      expectFail(await saveArtifactEdit(s, opportunityId, { scope: "opportunity", key: "cv" }, "a".repeat(1_048_577), 1), "invalid");
    } finally {
      await close();
    }
  });

  it("returns artifact_not_found for a key that does not exist", async () => {
    const { s, close, opportunityId } = await setup("edit5@example.com");
    try {
      expectFail(await saveArtifactEdit(s, opportunityId, { scope: "opportunity", key: "no-such-key" }, "# x", 1), "artifact_not_found");
    } finally {
      await close();
    }
  });

  it("returns not_found for user B on user A's job", async () => {
    const { db, close } = await makeTestDb();
    try {
      const alice = await createTestUser(db, "alice-edit@example.com");
      const bob = await createTestUser(db, "bob-edit@example.com");
      const a = scoped(db, alice.id);
      const b = scoped(db, bob.id);
      const created = expectOk(await createOpportunity(a, { companyName: "Northwind Labs", roleTitle: "Designer" }));
      await upsertArtifacts(a, created.id, [{ key: "cv", kind: "cv", title: null, scope: "opportunity", stage: null, bodyMd: "# CV" }], { origin: "pushed" });
      expectFail(await saveArtifactEdit(b, created.id, { scope: "opportunity", key: "cv" }, "# x", 1), "not_found");
    } finally {
      await close();
    }
  });
});

describe("base capture", () => {
  const ref = { scope: "opportunity", key: "cv" } as const;
  const pushedAt = (n: number) => new Date(`2026-02-0${n}T00:00:00Z`);

  async function seeded(email: string) {
    const { s, close, opportunityId } = await setup(email);
    const v1 = (await s.artifact.getVersion({ opportunityId }, "cv", 1))!;
    return { s, close, opportunityId, v1 };
  }

  it("the first in-app edit stores the pre-edit body as source_body_md", async () => {
    const { s, close, opportunityId, v1 } = await seeded("base1@example.com");
    try {
      expectOk(await saveArtifactEdit(s, opportunityId, ref, "# CV\nOriginal edited", 1, pushedAt(2)));
      const row = (await s.artifact.getVersion({ opportunityId }, "cv", 1))!;
      expect(row.sourceBodyMd).toBe(v1.bodyMd);
      expect(row.bodyMd).toBe("# CV\nOriginal edited");
    } finally {
      await close();
    }
  });

  it("a second in-place edit leaves the base alone", async () => {
    const { s, close, opportunityId, v1 } = await seeded("base2@example.com");
    try {
      expectOk(await saveArtifactEdit(s, opportunityId, ref, "# CV\nFirst edit", 1, pushedAt(2)));
      expectOk(await saveArtifactEdit(s, opportunityId, ref, "# CV\nSecond edit", 1, pushedAt(3)));
      const row = (await s.artifact.getVersion({ opportunityId }, "cv", 1))!;
      expect(row.sourceBodyMd).toBe(v1.bodyMd);
      expect(row.bodyMd).toBe("# CV\nSecond edit");
    } finally {
      await close();
    }
  });

  it("a fork from a sent version sets the base on the new row to the sent body", async () => {
    const { s, close, opportunityId, v1 } = await seeded("base3@example.com");
    try {
      const { markArtifactSent } = await import("@/lib/artifacts/sent");
      await markArtifactSent(s, opportunityId, "cv", 1, pushedAt(2));
      const result = expectOk(await saveArtifactEdit(s, opportunityId, ref, "# CV\nAfter sent", 1, pushedAt(3)));
      expect(result.status).toBe("versioned");
      const v2 = (await s.artifact.getVersion({ opportunityId }, "cv", 2))!;
      expect(v2.sourceBodyMd).toBe(v1.bodyMd);
      const sent = (await s.artifact.getVersion({ opportunityId }, "cv", 1))!;
      expect(sent.sourceBodyMd).toBeNull();
    } finally {
      await close();
    }
  });

  it("a fork from a stale base sets the base to the latest body", async () => {
    const { s, close, opportunityId } = await seeded("base4@example.com");
    try {
      await upsertArtifacts(
        s,
        opportunityId,
        [{ key: "cv", kind: "cv", title: "Kept title", scope: "opportunity", stage: null, bodyMd: "# CV\nChanged upstream" }],
        { origin: "pushed", now: pushedAt(2) },
      );
      const v2 = (await s.artifact.getVersion({ opportunityId }, "cv", 2))!;
      const result = expectOk(await saveArtifactEdit(s, opportunityId, ref, "# CV\nMy edit of v1", 1, pushedAt(3)));
      expect(result.status).toBe("versioned");
      const v3 = (await s.artifact.getVersion({ opportunityId }, "cv", 3))!;
      expect(v3.sourceBodyMd).toBe(v2.bodyMd);
    } finally {
      await close();
    }
  });

  it("push, paste and generated versions never set source_body_md", async () => {
    const { s, close, opportunityId } = await seeded("base5@example.com");
    try {
      const base = { key: "cv", kind: "cv", title: "Kept title", scope: "opportunity", stage: null } as const;
      await upsertArtifacts(s, opportunityId, [{ ...base, bodyMd: "# CV\nPushed again" }], { origin: "pushed", now: pushedAt(2) });
      await upsertArtifacts(s, opportunityId, [{ ...base, bodyMd: "# CV\nGenerated" }], { origin: "generated", now: pushedAt(3) });
      expectOk(
        await pasteArtifact(s, opportunityId, { target: { mode: "version", scope: "opportunity", key: "cv" }, title: "Kept title", kind: "cv", stageId: null, bodyMd: "# CV\nPasted" }, pushedAt(4)),
      );
      for (const version of [1, 2, 3, 4]) {
        const row = (await s.artifact.getVersion({ opportunityId }, "cv", version))!;
        expect(row.sourceBodyMd).toBeNull();
      }
    } finally {
      await close();
    }
  });

  it("listVersions returns no body and no base", async () => {
    const { s, close, opportunityId } = await seeded("base6@example.com");
    try {
      expectOk(await saveArtifactEdit(s, opportunityId, ref, "# CV\nEdited", 1, pushedAt(2)));
      const [row] = await s.artifact.listVersions({ opportunityId }, "cv");
      expect(Object.keys(row)).not.toContain("bodyMd");
      expect(Object.keys(row)).not.toContain("sourceBodyMd");
    } finally {
      await close();
    }
  });

  it("an edit to a manually created v1 also records its base", async () => {
    const { s, close, opportunityId } = await seeded("base7@example.com");
    try {
      const pasted = expectOk(
        await pasteArtifact(s, opportunityId, { target: { mode: "new" }, title: "Notes", kind: "other", stageId: null, bodyMd: "# Notes\nPasted body" }, pushedAt(2)),
      );
      expectOk(await saveArtifactEdit(s, opportunityId, { scope: "opportunity", key: pasted.key }, "# Notes\nEdited body", 1, pushedAt(3)));
      const row = (await s.artifact.getVersion({ opportunityId }, pasted.key, 1))!;
      expect(row.sourceBodyMd).toBe("# Notes\nPasted body");
    } finally {
      await close();
    }
  });
});

describe("saveEditInScope", () => {
  it("called inside a caller's transaction edits in place and sets the base, same as saveArtifactEdit", async () => {
    const { s, close, opportunityId } = await setup("scope1@example.com");
    try {
      const v1 = (await s.artifact.getVersion({ opportunityId }, "cv", 1))!;
      const result = await s.transaction(async (tx) => {
        await tx.opportunity.lockById(opportunityId);
        return saveEditInScope(tx, { opportunityId }, "cv", "# CV\nEdited here", 1, new Date("2026-01-02T00:00:00Z"));
      });
      expect(expectOk(result)).toEqual({ status: "edited", version: 1, title: "Kept title" });
      const row = (await s.artifact.getVersion({ opportunityId }, "cv", 1))!;
      expect(row.bodyMd).toBe("# CV\nEdited here");
      expect(row.sourceBodyMd).toBe(v1.bodyMd);
    } finally {
      await close();
    }
  });

  it("with a { companyId } scope edits a company document without any opportunity", async () => {
    const { s, close, opportunityId } = await setup("scope2@example.com");
    try {
      const opportunity = (await s.opportunity.getById(opportunityId))!;
      await upsertArtifacts(
        s,
        opportunityId,
        [{ key: "recon", kind: "research", title: null, scope: "company", stage: null, bodyMd: "# Recon\nShared" }],
        { origin: "pushed", now: new Date("2026-01-01T00:00:00Z") },
      );
      const companyId = opportunity.companyId;
      const result = await s.transaction(async (tx) => {
        await tx.company.lockById(companyId);
        return saveEditInScope(tx, { companyId }, "recon", "# Recon\nShared, edited", 1, new Date("2026-01-02T00:00:00Z"));
      });
      expect(expectOk(result).status).toBe("edited");
      const row = (await s.artifact.getVersion({ companyId }, "recon", 1))!;
      expect(row.bodyMd).toBe("# Recon\nShared, edited");
      expect(row.sourceBodyMd).toBe("# Recon\nShared");
    } finally {
      await close();
    }
  });
});
