import { describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import { scoped } from "@/lib/db/scoped";
import type { Scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { upsertArtifacts } from "@/lib/artifacts/upsert";
import { saveArtifactEdit } from "@/lib/artifacts/edit";
import { carryJobEditsAction } from "@/app/(app)/jobs/[slug]/carry-actions";
import { carryCompanyEditsAction } from "@/app/(app)/companies/[id]/carry-actions";
import { makeTestDb, createTestUser } from "../helpers/db";
import { expectOk } from "../helpers/result";

const harness = vi.hoisted(() => ({
  db: undefined as Db | undefined,
  userId: "",
  signedIn: true,
  revalidated: [] as string[],
}));

vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => {
    if (!harness.signedIn) throw new Error("no session");
    return { id: harness.userId };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => harness.revalidated.push(p) }));
vi.mock("@/lib/db/scoped", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/scoped")>();
  return { ...actual, scopedFor: (userId: string) => actual.scoped(harness.db!, userId) };
});

const V1 = "# CV\n- Alpha\n- Bravo\n- Charlie\n- Delta\n- Echo\n- Foxtrot\n";
const day = (n: number) => new Date(`2026-03-${String(n).padStart(2, "0")}T00:00:00Z`);

function push(s: Scoped, opportunityId: string, key: string, kind: "cv" | "research", scope: "opportunity" | "company", body: string, n: number) {
  return upsertArtifacts(s, opportunityId, [{ key, kind, title: null, scope, stage: null, bodyMd: body }], { origin: "pushed", now: day(n) });
}

async function setup(db: Db, email: string) {
  harness.db = db;
  harness.userId = (await createTestUser(db, email)).id;
  harness.revalidated = [];
  harness.signedIn = true;
  const s = scoped(db, harness.userId);
  const created = expectOk(await createOpportunity(s, { companyName: "Northwind Labs", roleTitle: "Designer" }));
  const opportunity = (await s.opportunity.getById(created.id))!;
  return { s, opportunityId: created.id, slug: opportunity.slug, companyId: opportunity.companyId };
}

async function input(s: Scoped, ref: { opportunityId: string } | { companyId: string }, key: string, choices = {}) {
  const a = (await s.artifact.getVersion(ref, key, 1))!;
  const b = (await s.artifact.getVersion(ref, key, 2))!;
  return { fromVersion: 1, ontoVersion: 2, fromHash: a.contentHash, ontoHash: b.contentHash, choices };
}

async function editedThenPushed(s: Scoped, opportunityId: string, key: string, kind: "cv" | "research", scope: "opportunity" | "company") {
  await push(s, opportunityId, key, kind, scope, V1, 1);
  const ref = { scope, key };
  expectOk(await saveArtifactEdit(s, opportunityId, ref, V1.replace("Alpha", "Alpha mine"), 1, day(2)));
  await push(s, opportunityId, key, kind, scope, V1.replace("Charlie", "Charlie new"), 3);
}

describe("carry actions", () => {
  it("requires a session", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { s, opportunityId, slug } = await setup(db, "carry-a1@example.com");
      await editedThenPushed(s, opportunityId, "cv", "cv", "opportunity");
      const body = await input(s, { opportunityId }, "cv");
      harness.signedIn = false;
      await expect(carryJobEditsAction(slug, "cv", "opportunity", body)).rejects.toThrow("no session");
    } finally {
      await close();
    }
  });

  it("carries a job document, revalidates the job page and returns the Documents tab link", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { s, opportunityId, slug } = await setup(db, "carry-a2@example.com");
      await editedThenPushed(s, opportunityId, "cv", "cv", "opportunity");
      const result = await carryJobEditsAction(slug, "cv", "opportunity", await input(s, { opportunityId }, "cv"));
      expect(result).toEqual({ ok: true, status: "edited", version: 2, href: `/jobs/${slug}?tab=documents&doc=job:cv` });
      expect(harness.revalidated).toEqual([`/jobs/${slug}`]);
      const row = (await s.artifact.getVersion({ opportunityId }, "cv", 2))!;
      expect(row.bodyMd).toContain("Alpha mine");
      expect(row.bodyMd).toContain("Charlie new");
    } finally {
      await close();
    }
  });

  it("rejects another user's slug with not_found and writes nothing", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { s, opportunityId, slug } = await setup(db, "carry-a3@example.com");
      await editedThenPushed(s, opportunityId, "cv", "cv", "opportunity");
      const body = await input(s, { opportunityId }, "cv");
      harness.userId = (await createTestUser(db, "carry-intruder@example.com")).id;
      const result = await carryJobEditsAction(slug, "cv", "opportunity", body);
      expect(result).toMatchObject({ ok: false, code: "not_found" });
      const row = (await s.artifact.getVersion({ opportunityId }, "cv", 2))!;
      expect(row.bodyMd).not.toContain("Alpha mine");
    } finally {
      await close();
    }
  });

  it("passes scope company through and revalidates every job at that company", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { s, opportunityId, slug, companyId } = await setup(db, "carry-a4@example.com");
      const second = expectOk(await createOpportunity(s, { companyName: "Northwind Labs", roleTitle: "Researcher" }));
      const secondSlug = (await s.opportunity.getById(second.id))!.slug;
      await editedThenPushed(s, opportunityId, "recon", "research", "company");
      const result = await carryJobEditsAction(slug, "recon", "company", await input(s, { companyId }, "recon"));
      expect(result).toEqual({ ok: true, status: "edited", version: 2, href: `/jobs/${secondSlug}?tab=research&doc=company:recon` }); // the company's newest job, as documentHrefForCompany says
      expect(new Set(harness.revalidated)).toEqual(new Set([`/jobs/${slug}`, `/jobs/${secondSlug}`]));
    } finally {
      await close();
    }
  });

  it("returns invalid for a malformed input and stale for a moved hash", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { s, opportunityId, slug } = await setup(db, "carry-a5@example.com");
      await editedThenPushed(s, opportunityId, "cv", "cv", "opportunity");
      const good = await input(s, { opportunityId }, "cv");
      expect(await carryJobEditsAction(slug, "cv", "opportunity", { ...good, fromVersion: 0 })).toMatchObject({ ok: false, code: "invalid" });
      expect(await carryJobEditsAction(slug, "cv", "opportunity", { ...good, ontoHash: "nope" })).toMatchObject({ ok: false, code: "stale" });
    } finally {
      await close();
    }
  });

  it("the company action carries a company document and rejects an unknown company", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { s, opportunityId, slug, companyId } = await setup(db, "carry-a6@example.com");
      await editedThenPushed(s, opportunityId, "recon", "research", "company");
      const result = await carryCompanyEditsAction(companyId, "recon", await input(s, { companyId }, "recon"));
      expect(result).toMatchObject({ ok: true, status: "edited", version: 2 });
      expect(harness.revalidated).toContain(`/jobs/${slug}`);
      expect(harness.revalidated).toContain(`/companies/${companyId}`);
      const missing = await carryCompanyEditsAction("00000000-0000-4000-8000-000000000000", "recon", await input(s, { companyId }, "recon"));
      expect(missing).toMatchObject({ ok: false, code: "not_found" });
    } finally {
      await close();
    }
  });
});
