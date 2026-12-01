import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { upsertArtifacts } from "@/lib/artifacts/upsert";
import { saveArtifactEdit } from "@/lib/artifacts/edit";
import { pasteArtifact } from "@/lib/artifacts/paste";
import { setRefreshRequest, clearRefreshRequest } from "@/lib/artifacts/refresh-columns";
import { expectOk } from "../helpers/result";

const ASKED = new Date("2026-02-01T00:00:00Z");

async function setup(email: string) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, email);
  const s = scoped(db, user.id);
  const created = expectOk(await createOpportunity(s, { companyName: "Northwind Labs", roleTitle: "Designer" }));
  const push = (body: string, now: string) =>
    upsertArtifacts(
      s,
      created.id,
      [{ key: "research", kind: "research", title: "Research", scope: "opportunity", stage: null, bodyMd: body }],
      { origin: "pushed", now: new Date(now) },
    );
  expectOk(await push("# Research\nFirst", "2026-01-01T00:00:00Z"));
  const v1 = (await s.artifact.getLatest({ opportunityId: created.id }, "research"))!;
  await s.transaction(async (tx) => setRefreshRequest(tx, v1.id, ASKED, "Check the funding round"));
  return { s, close, opportunityId: created.id, push, v1Id: v1.id };
}

describe("refresh columns", () => {
  it("setRefreshRequest and clearRefreshRequest write and clear both columns", async () => {
    const { s, close, opportunityId, v1Id } = await setup("rc0@example.com");
    try {
      const open = await s.artifact.getLatest({ opportunityId }, "research");
      expect(open?.refreshRequestedAt?.toISOString()).toBe(ASKED.toISOString());
      expect(open?.refreshNote).toBe("Check the funding round");
      await s.transaction(async (tx) => clearRefreshRequest(tx, v1Id));
      const cleared = await s.artifact.getLatest({ opportunityId }, "research");
      expect(cleared?.refreshRequestedAt).toBeNull();
      expect(cleared?.refreshNote).toBeNull();
    } finally {
      await close();
    }
  });

  it("a pushed new version of the key has both columns null, so an open request on the old version disappears with no extra write", async () => {
    const { s, close, opportunityId, push } = await setup("rc1@example.com");
    try {
      expectOk(await push("# Research\nSecond", "2026-02-02T00:00:00Z"));
      const latest = await s.artifact.getLatest({ opportunityId }, "research");
      expect(latest?.version).toBe(2);
      expect(latest?.refreshRequestedAt).toBeNull();
      expect(latest?.refreshNote).toBeNull();
    } finally {
      await close();
    }
  });

  it("a paste of a new version clears it the same way", async () => {
    const { s, close, opportunityId } = await setup("rc2@example.com");
    try {
      expectOk(
        await pasteArtifact(
          s,
          opportunityId,
          { target: { mode: "version", scope: "opportunity", key: "research" }, title: "Research", kind: "research", stageId: null, bodyMd: "# Research\nPasted" },
          new Date("2026-02-02T00:00:00Z"),
        ),
      );
      const latest = await s.artifact.getLatest({ opportunityId }, "research");
      expect(latest?.version).toBe(2);
      expect(latest?.refreshRequestedAt).toBeNull();
      expect(latest?.refreshNote).toBeNull();
    } finally {
      await close();
    }
  });

  it("an in-place edit (saveArtifactEdit) keeps the request open on that row", async () => {
    const { s, close, opportunityId } = await setup("rc3@example.com");
    try {
      const out = expectOk(
        await saveArtifactEdit(s, opportunityId, { scope: "opportunity", key: "research" }, "# Research\nEdited", 1, new Date("2026-02-02T00:00:00Z")),
      );
      expect(out.status).toBe("edited");
      const latest = await s.artifact.getLatest({ opportunityId }, "research");
      expect(latest?.version).toBe(1);
      expect(latest?.refreshRequestedAt?.toISOString()).toBe(ASKED.toISOString());
      expect(latest?.refreshNote).toBe("Check the funding round");
    } finally {
      await close();
    }
  });

  it("an unchanged push keeps it open", async () => {
    const { s, close, opportunityId, push } = await setup("rc4@example.com");
    try {
      const out = expectOk(await push("# Research\nFirst", "2026-02-02T00:00:00Z"));
      expect(out.results[0].status).toBe("unchanged");
      const latest = await s.artifact.getLatest({ opportunityId }, "research");
      expect(latest?.refreshRequestedAt?.toISOString()).toBe(ASKED.toISOString());
    } finally {
      await close();
    }
  });

  it("listVersions and listLatestForOpportunity return the two fields (they are metadata), and still no bodyMd", async () => {
    const { s, close, opportunityId } = await setup("rc5@example.com");
    try {
      const versions = await s.artifact.listVersions({ opportunityId }, "research");
      const latest = await s.artifact.listLatestForOpportunity(opportunityId);
      for (const meta of [versions[0], latest[0]]) {
        expect(meta.refreshRequestedAt?.toISOString()).toBe(ASKED.toISOString());
        expect(meta.refreshNote).toBe("Check the funding round");
        expect(meta).not.toHaveProperty("bodyMd");
      }
    } finally {
      await close();
    }
  });
});
