import { describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import { scoped } from "@/lib/db/scoped";
import type { Scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { upsertArtifacts } from "@/lib/artifacts/upsert";
import { listRefreshRequests } from "@/lib/research/refresh";
import { cancelRefreshAction, refreshPromptAction, requestRefreshAction } from "@/app/(app)/research-actions";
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

async function setup(db: Db, email: string) {
  harness.db = db;
  harness.userId = (await createTestUser(db, email)).id;
  harness.revalidated = [];
  harness.signedIn = true;
  const s = scoped(db, harness.userId);
  const created = expectOk(await createOpportunity(s, { companyName: "Northwind Labs", roleTitle: "Designer" }));
  const opportunity = (await s.opportunity.getById(created.id))!;
  const push = (key: string, kind: string, scope: "opportunity" | "company", body: string) =>
    upsertArtifacts(s, created.id, [{ key, kind, title: key, scope, stage: null, bodyMd: body }], { origin: "pushed" });
  expectOk(await push("recon", "research", "opportunity", "# Recon\nOne"));
  expectOk(await push("company-recon", "research", "company", "# Company\nOne"));
  expectOk(await push("cv", "cv", "opportunity", "# CV"));
  return { s, push, slug: opportunity.slug, opportunityId: created.id, companyId: opportunity.companyId };
}

const requests = (s: Scoped, opportunityId: string, companyId: string) => listRefreshRequests(s, { opportunityId, companyId });

describe("refresh actions", () => {
  it("require a session", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { slug } = await setup(db, "ra1@example.com");
      harness.signedIn = false;
      const target = { slug, scope: "opportunity" } as const;
      await expect(requestRefreshAction(target, "recon", "", 1)).rejects.toThrow("no session");
      await expect(cancelRefreshAction(target, "recon")).rejects.toThrow("no session");
      await expect(refreshPromptAction(target, "recon", "")).rejects.toThrow("no session");
    } finally {
      await close();
    }
  });

  it("request writes through the refresh module, revalidates the job page, and cancel clears it", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { s, slug, opportunityId, companyId } = await setup(db, "ra2@example.com");
      const target = { slug, scope: "opportunity" } as const;
      expect(await requestRefreshAction(target, "recon", "Look at funding", 1)).toEqual({ ok: true, data: { movedFrom: null, version: 1 } });
      expect(harness.revalidated).toContain(`/jobs/${slug}`);
      expect((await requests(s, opportunityId, companyId)).map((r) => [r.key, r.note])).toEqual([["recon", "Look at funding"]]);
      expect(await cancelRefreshAction(target, "recon")).toEqual({ ok: true });
      expect(await requests(s, opportunityId, companyId)).toEqual([]);
      const again = await cancelRefreshAction(target, "recon");
      expect(again).toMatchObject({ ok: false, code: "nothing_to_cancel" });
    } finally {
      await close();
    }
  });

  it("a request from an older viewed version reports where it landed", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { push, slug } = await setup(db, "ra3@example.com");
      expectOk(await push("recon", "research", "opportunity", "# Recon\nTwo"));
      const out = await requestRefreshAction({ slug, scope: "opportunity" }, "recon", "", 1);
      expect(out).toEqual({ ok: true, data: { movedFrom: 1, version: 2 } });
    } finally {
      await close();
    }
  });

  it("a company-scope target on a job page requests the company document and revalidates the company's other jobs", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { s, slug, opportunityId, companyId } = await setup(db, "ra4@example.com");
      const second = expectOk(await createOpportunity(s, { companyName: "Northwind Labs", roleTitle: "Lead" }));
      const secondSlug = (await s.opportunity.getById(second.id))!.slug;
      expect(await requestRefreshAction({ slug, scope: "company" }, "company-recon", "n", 1)).toMatchObject({ ok: true });
      expect(harness.revalidated).toEqual(expect.arrayContaining([`/jobs/${slug}`, `/jobs/${secondSlug}`]));
      expect((await requests(s, opportunityId, companyId)).map((r) => [r.key, r.scope])).toEqual([["company-recon", "company"]]);
    } finally {
      await close();
    }
  });

  it("a company target works for the company page; a cv, an unknown key and a note over 500 characters are refused", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { s, slug, opportunityId, companyId } = await setup(db, "ra5@example.com");
      expect(await requestRefreshAction({ companyId }, "company-recon", "", 1)).toMatchObject({ ok: true });
      expect(harness.revalidated).toEqual(expect.arrayContaining([`/companies/${companyId}`, `/jobs/${slug}`]));
      const job = { slug, scope: "opportunity" } as const;
      expect(await requestRefreshAction(job, "cv", "", 1)).toMatchObject({ ok: false, code: "not_refreshable" });
      expect(await requestRefreshAction(job, "nope", "", 1)).toMatchObject({ ok: false, code: "artifact_not_found" });
      expect(await requestRefreshAction(job, "recon", "x".repeat(501), 1)).toMatchObject({ ok: false, code: "invalid" });
      expect(await requestRefreshAction(job, "Bad Key!", "", 1)).toMatchObject({ ok: false, code: "invalid" });
      expect((await requests(s, opportunityId, companyId)).map((r) => r.key)).toEqual(["company-recon"]);
    } finally {
      await close();
    }
  });

  it("another user's slug or company id returns not_found and writes nothing", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { s, slug, opportunityId, companyId } = await setup(db, "ra6@example.com");
      harness.userId = (await createTestUser(db, "ra6-other@example.com")).id;
      expect(await requestRefreshAction({ slug, scope: "opportunity" }, "recon", "", 1)).toMatchObject({ ok: false, code: "not_found" });
      expect(await requestRefreshAction({ companyId }, "company-recon", "", 1)).toMatchObject({ ok: false, code: "not_found" });
      expect(await cancelRefreshAction({ slug, scope: "opportunity" }, "recon")).toMatchObject({ ok: false, code: "not_found" });
      expect(await refreshPromptAction({ slug, scope: "opportunity" }, "recon", "")).toMatchObject({ ok: false, code: "not_found" });
      expect(await requests(s, opportunityId, companyId)).toEqual([]);
    } finally {
      await close();
    }
  });

  it("refreshPromptAction returns the prompt with the note, the context document and the markdown, and no person email", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { s, slug, companyId } = await setup(db, "ra7@example.com");
      await s.person.insert({ companyId, name: "Dana Reyes", email: "dana.reyes@example.com" } as never);
      const out = await refreshPromptAction({ slug, scope: "opportunity" }, "recon", "Check headcount");
      expect(out.ok).toBe(true);
      if (!out.ok) return;
      expect(out.data.text).toContain("Note for this refresh:\nCheck headcount\n");
      expect(out.data.text).toContain("Document: recon (key recon, version 1)");
      expect(out.data.text).toContain("# Recon\nOne");
      expect(out.data.text).toContain("jobsmith: context/v1");
      expect(out.data.text).not.toContain("dana.reyes@example.com");
      expect(await refreshPromptAction({ slug, scope: "opportunity" }, "cv", "")).toMatchObject({ ok: false, code: "invalid" });
      expect(await refreshPromptAction({ slug, scope: "opportunity" }, "recon", "x".repeat(501))).toMatchObject({ ok: false, code: "invalid" });
    } finally {
      await close();
    }
  });

  it("for a company-only target the context comes from the company's newest job", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { s, companyId } = await setup(db, "ra8@example.com");
      const newer = expectOk(await createOpportunity(s, { companyName: "Northwind Labs", roleTitle: "Principal Designer" }));
      const out = await refreshPromptAction({ companyId }, "company-recon", "");
      expect(out.ok).toBe(true);
      if (out.ok) {
        expect(out.data.text).toContain("Principal Designer");
        expect(out.data.text).toContain("Note for this refresh:\nNo note.");
      }
      void newer;
    } finally {
      await close();
    }
  });
});
