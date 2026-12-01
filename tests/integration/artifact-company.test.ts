import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { COMPANY_KINDS, pasteCompanyArtifact, saveCompanyArtifactEdit } from "@/lib/artifacts/company";
import { ARTIFACT_KINDS } from "@/lib/artifacts/kinds";
import { expectOk, expectFail } from "../helpers/result";

const NOW = new Date("2026-11-29T12:00:00.000Z");

async function setup() {
  const { db, close } = await makeTestDb();
  const s = scoped(db, (await createTestUser(db, `acomp-${crypto.randomUUID()}@example.com`)).id);
  const company = await s.company.insert({ name: "Northwind", nameKey: "northwind" });
  return { db, close, s, company };
}

function spyLocks(s: Scoped, calls: string[]): Scoped {
  return {
    ...s,
    transaction: (fn) =>
      s.transaction((tx) =>
        fn({
          ...tx,
          company: { ...tx.company, lockById: async (id: string) => (calls.push(`company:${id}`), tx.company.lockById(id)) },
          opportunity: { ...tx.opportunity, lockById: async (id: string) => (calls.push(`opportunity:${id}`), tx.opportunity.lockById(id)) },
        }),
      ),
  };
}

describe("company-only documents", () => {
  it("COMPANY_KINDS equals the kinds with companyWide true in lib/artifacts/kinds.ts", () => {
    expect([...COMPANY_KINDS].sort()).toEqual(ARTIFACT_KINDS.filter((k) => k.companyWide).map((k) => k.kind).sort());
  });

  it("pasteCompanyArtifact new: key from the title, unique among the company's keys, scope company, origin pasted, version 1", async () => {
    const { s, close, company } = await setup();
    try {
      const first = expectOk(await pasteCompanyArtifact(s, company.id, { target: { mode: "new" }, title: "Northwind research", kind: "research", bodyMd: "# Northwind\n\nNotes." }, NOW));
      const second = expectOk(await pasteCompanyArtifact(s, company.id, { target: { mode: "new" }, title: "Northwind research", kind: "research", bodyMd: "# Again" }, NOW));
      expect([first.key, first.scope, first.status, first.version, first.title]).toEqual(["northwind-research", "company", "created", 1, "Northwind research"]);
      expect(second.key).toBe("northwind-research-2");
      const row = await s.artifact.getLatest({ companyId: company.id }, "northwind-research");
      expect(row).toMatchObject({ origin: "pasted", opportunityId: null, companyId: company.id, kind: "research" });
    } finally {
      await close();
    }
  });

  it("pasteCompanyArtifact version: adds version 2 with origin pasted; an identical body is unchanged", async () => {
    const { s, close, company } = await setup();
    try {
      const created = expectOk(await pasteCompanyArtifact(s, company.id, { target: { mode: "new" }, title: "People", kind: "people_notes", bodyMd: "# People\n\nPriya." }, NOW));
      const v2 = expectOk(await pasteCompanyArtifact(s, company.id, { target: { mode: "version", key: created.key }, title: "People", kind: "people_notes", bodyMd: "# People\n\nPriya, Sam." }, NOW));
      expect([v2.status, v2.version]).toEqual(["versioned", 2]);
      const same = expectOk(await pasteCompanyArtifact(s, company.id, { target: { mode: "version", key: created.key }, title: "People", kind: "people_notes", bodyMd: "# People\n\nPriya, Sam." }, NOW));
      expect([same.status, same.version]).toEqual(["unchanged", 2]);
      expectFail(await pasteCompanyArtifact(s, company.id, { target: { mode: "version", key: "missing" }, title: "X", kind: "research", bodyMd: "# X" }, NOW), "artifact_not_found");
    } finally {
      await close();
    }
  });

  it("a kind outside research, fit_brief and people_notes returns invalid 'Only research, fit briefs and people notes can live on a company.'", async () => {
    const { s, close, company } = await setup();
    try {
      const result = await pasteCompanyArtifact(s, company.id, { target: { mode: "new" }, title: "CV", kind: "cv", bodyMd: "# CV" }, NOW);
      expect(result).toEqual({ ok: false, code: "invalid", message: "Only research, fit briefs and people notes can live on a company." });
    } finally {
      await close();
    }
  });

  it("a paste never writes an artifact_pushed event (origin pasted) and needs no opportunity", async () => {
    const { s, close, company } = await setup();
    try {
      expectOk(await pasteCompanyArtifact(s, company.id, { target: { mode: "new" }, title: "Research", kind: "research", bodyMd: "# R" }, NOW));
      expect(await s.event.listAll()).toEqual([]);
      expect(await s.opportunity.listAll()).toEqual([]);
    } finally {
      await close();
    }
  });

  it("saveCompanyArtifactEdit edits a company document in place, sets the base on its first edit, forks nothing for an unsent document, and locks only the company row", async () => {
    const { s, close, company } = await setup();
    try {
      const created = expectOk(await pasteCompanyArtifact(s, company.id, { target: { mode: "new" }, title: "Research", kind: "research", bodyMd: "# Research\n\nOriginal." }, NOW));
      const calls: string[] = [];
      expectOk(await saveCompanyArtifactEdit(spyLocks(s, calls), company.id, created.key, "# Research\n\nEdited.", 1, NOW));
      expect(calls).toEqual([`company:${company.id}`]);
      const versions = await s.artifact.listVersions({ companyId: company.id }, created.key);
      expect(versions).toHaveLength(1);
      const row = await s.artifact.getVersion({ companyId: company.id }, created.key, 1);
      expect(row).toMatchObject({ bodyMd: "# Research\n\nEdited.", sourceBodyMd: "# Research\n\nOriginal." });
      expectOk(await saveCompanyArtifactEdit(s, company.id, created.key, "# Research\n\nEdited twice.", 1, NOW));
      expect((await s.artifact.getVersion({ companyId: company.id }, created.key, 1))?.sourceBodyMd).toBe("# Research\n\nOriginal.");
    } finally {
      await close();
    }
  });

  it("an edit with a stale baseVersion forks a new version exactly as saveArtifactEdit does", async () => {
    const { s, close, company } = await setup();
    try {
      const created = expectOk(await pasteCompanyArtifact(s, company.id, { target: { mode: "new" }, title: "Research", kind: "research", bodyMd: "# A" }, NOW));
      expectOk(await pasteCompanyArtifact(s, company.id, { target: { mode: "version", key: created.key }, title: "Research", kind: "research", bodyMd: "# B" }, NOW));
      const outcome = expectOk(await saveCompanyArtifactEdit(s, company.id, created.key, "# C", 1, NOW));
      expect([outcome.status, outcome.version]).toEqual(["versioned", 3]);
      expect((await s.artifact.listVersions({ companyId: company.id }, created.key)).length).toBe(3);
    } finally {
      await close();
    }
  });

  it("another user's company is not_found", async () => {
    const { db, s, close, company } = await setup();
    try {
      const created = expectOk(await pasteCompanyArtifact(s, company.id, { target: { mode: "new" }, title: "Research", kind: "research", bodyMd: "# A" }, NOW));
      const other = scoped(db, (await createTestUser(db, "acomp-other@example.com")).id);
      expectFail(await pasteCompanyArtifact(other, company.id, { target: { mode: "new" }, title: "X", kind: "research", bodyMd: "# X" }, NOW), "not_found");
      expectFail(await saveCompanyArtifactEdit(other, company.id, created.key, "# hacked", 1, NOW), "not_found");
    } finally {
      await close();
    }
  });
});
