import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { upsertArtifacts } from "@/lib/artifacts/upsert";
import { loadWhatsNew, panelOpen, staleNote } from "@/lib/research/panel";
import { loadJobCompare } from "@/lib/compare/page-model";
import { expectOk } from "../helpers/result";

async function setup(email: string) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, email);
  const s = scoped(db, user.id);
  const created = expectOk(await createOpportunity(s, { companyName: "Northwind Labs", roleTitle: "Designer" }));
  const opportunity = (await s.opportunity.getById(created.id))!;
  const push = (key: string, kind: string, scope: "opportunity" | "company", bodyMd: string) =>
    upsertArtifacts(s, created.id, [{ key, kind, title: key, scope, stage: null, bodyMd }], { origin: "pushed" });
  return { s, close, push, slug: created.slug, job: { opportunityId: created.id }, companyId: opportunity.companyId };
}

describe("loadWhatsNew", () => {
  it("compares version n with n-1, passes the company's person names, and returns null for version 1 and for a cv", async () => {
    const { s, close, push, job, companyId } = await setup("panel1@example.com");
    try {
      await s.person.insert({ companyId, name: "Dana Reyes" } as never);
      expectOk(await push("recon", "research", "opportunity", "# Recon\n\n## Product\nOld text.\n"));
      expectOk(await push("recon", "research", "opportunity", "# Recon\n\n## Product\nOld text.\n\n## Funding\nDana Reyes leads it.\n"));
      expectOk(await push("cv", "cv", "opportunity", "# CV\nOne"));
      expectOk(await push("cv", "cv", "opportunity", "# CV\nTwo"));

      const out = await loadWhatsNew(s, job, companyId, "recon", 2);
      expect(out!.baseVersion).toBe(1);
      const texts = out!.lines.map((l) => l.text);
      expect(texts).toContain("New section: Funding.");
      expect(texts).toContain("Now mentions Dana Reyes.");

      expect(await loadWhatsNew(s, job, companyId, "recon", 1)).toBeNull();
      expect(await loadWhatsNew(s, job, companyId, "cv", 2)).toBeNull();
      expect(await loadWhatsNew(s, job, companyId, "missing", 2)).toBeNull();
    } finally {
      await close();
    }
  });
});

describe("panelOpen", () => {
  it("is open for 7 days after the version was created and collapsed after that", () => {
    const created = new Date("2026-03-01T12:00:00Z");
    const at = (days: number) => new Date(created.getTime() + days * 86_400_000);
    expect(panelOpen(created, at(0))).toBe(true);
    expect(panelOpen(created, at(7))).toBe(true);
    expect(panelOpen(created, new Date(at(7).getTime() + 1))).toBe(false);
  });
});

describe("staleNote", () => {
  it("is '41 days old' for a research kind older than 30 days and null for a cv or a fresh document", () => {
    const now = new Date("2026-03-01T12:00:00Z");
    const old = new Date(now.getTime() - 41 * 86_400_000);
    const fresh = new Date(now.getTime() - 5 * 86_400_000);
    expect(staleNote({ kind: "research", createdAt: old, editedAt: null }, now)).toBe("41 days old");
    expect(staleNote({ kind: "fit_brief", createdAt: old, editedAt: null }, now)).toBe("41 days old");
    expect(staleNote({ kind: "people_notes", createdAt: old, editedAt: null }, now)).toBe("41 days old");
    expect(staleNote({ kind: "cv", createdAt: old, editedAt: null }, now)).toBeNull();
    expect(staleNote({ kind: "research", createdAt: fresh, editedAt: null }, now)).toBeNull();
    expect(staleNote({ kind: "research", createdAt: old, editedAt: fresh }, now)).toBeNull();
  });
});

describe("compare page model what's new", () => {
  it("carries the list for a research kind and none for a cover letter", async () => {
    const { s, close, push, slug } = await setup("panel2@example.com");
    try {
      expectOk(await push("recon", "research", "opportunity", "# R\n\n## A\nx\n"));
      expectOk(await push("recon", "research", "opportunity", "# R\n\n## A\nx\n\n## Funding\ny\n"));
      expectOk(await push("cl", "cover_letter", "opportunity", "# L\nOne\n"));
      expectOk(await push("cl", "cover_letter", "opportunity", "# L\nTwo\n\n## Extra\nz\n"));
      const research = await loadJobCompare(s, slug, { doc: "job:recon" });
      const letter = await loadJobCompare(s, slug, { doc: "job:cl" });
      expect(research.status === "ok" && research.whatsNew?.map((l) => l.text)).toContain("New section: Funding.");
      expect(letter.status === "ok" && letter.whatsNew).toBeNull();
    } finally {
      await close();
    }
  });
});
