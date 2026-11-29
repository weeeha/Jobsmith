import { describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { upsertArtifacts } from "@/lib/artifacts/upsert";
import { requestRefresh, cancelRefresh, listRefreshRequests, refreshRequestOf } from "@/lib/research/refresh";
import { expectOk, expectFail } from "../helpers/result";

const T0 = new Date("2026-02-01T00:00:00Z");

async function setup(email: string) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, email);
  const s = scoped(db, user.id);
  const created = expectOk(await createOpportunity(s, { companyName: "Northwind Labs", roleTitle: "Designer" }));
  const opportunity = (await s.opportunity.getById(created.id))!;
  const push = (key: string, kind: string, scope: "opportunity" | "company", body: string) =>
    upsertArtifacts(s, created.id, [{ key, kind, title: key, scope, stage: null, bodyMd: body }], { origin: "pushed", now: T0 });
  expectOk(await push("research", "research", "opportunity", "# Research\nOne"));
  expectOk(await push("company-research", "research", "company", "# Company\nOne"));
  expectOk(await push("cv", "cv", "opportunity", "# CV"));
  const job = { opportunityId: created.id };
  const company = { companyId: opportunity.companyId };
  return { s, db, close, push, job, company, opportunityId: created.id, companyId: opportunity.companyId };
}

describe("requestRefresh and cancelRefresh", () => {
  it("requestRefresh sets time and note on the latest version, list shows it with kind, scope, version", async () => {
    const { s, close, job, opportunityId, companyId } = await setup("rr1@example.com");
    try {
      const now = new Date("2026-03-01T00:00:00Z");
      const out = expectOk(await requestRefresh(s, job, "research", { note: "  Look at the new CTO  " }, now));
      expect(out).toEqual({ version: 1, movedFrom: null });
      expect(await listRefreshRequests(s, { opportunityId, companyId })).toEqual([
        { key: "research", kind: "research", scope: "opportunity", version: 1, requestedAt: now, note: "Look at the new CTO" },
      ]);
    } finally {
      await close();
    }
  });

  it("a request made from an older viewed version applies to the latest and returns movedFrom with the older number", async () => {
    const { s, close, job, push } = await setup("rr2@example.com");
    try {
      expectOk(await push("research", "research", "opportunity", "# Research\nTwo"));
      const out = expectOk(await requestRefresh(s, job, "research", { note: null, viewedVersion: 1 }, T0));
      expect(out).toEqual({ version: 2, movedFrom: 1 });
      const same = expectOk(await requestRefresh(s, job, "research", { note: null, viewedVersion: 2 }, T0));
      expect(same.movedFrom).toBeNull();
      const v1 = (await s.artifact.getVersion(job, "research", 1))!;
      expect(refreshRequestOf(v1)).toBeNull();
    } finally {
      await close();
    }
  });

  it("requesting again replaces the note and time; a note of 501 characters returns invalid; a blank note stores null", async () => {
    const { s, close, job } = await setup("rr3@example.com");
    try {
      expectOk(await requestRefresh(s, job, "research", { note: "first" }, T0));
      const later = new Date("2026-03-05T00:00:00Z");
      expectOk(await requestRefresh(s, job, "research", { note: "second" }, later));
      expect(refreshRequestOf((await s.artifact.getLatest(job, "research"))!)).toEqual({ at: later, note: "second" });
      expectFail(await requestRefresh(s, job, "research", { note: "x".repeat(501) }, T0), "invalid");
      expectOk(await requestRefresh(s, job, "research", { note: "x".repeat(500) }, T0));
      expectOk(await requestRefresh(s, job, "research", { note: "   " }, T0));
      expect(refreshRequestOf((await s.artifact.getLatest(job, "research"))!)).toEqual({ at: T0, note: "" });
      expect((await s.artifact.getLatest(job, "research"))!.refreshNote).toBeNull();
    } finally {
      await close();
    }
  });

  it("a cv (not a research kind) returns not_refreshable; an unknown key returns artifact_not_found", async () => {
    const { s, close, job } = await setup("rr4@example.com");
    try {
      expectFail(await requestRefresh(s, job, "cv", { note: null }, T0), "not_refreshable");
      expectFail(await requestRefresh(s, job, "nope", { note: null }, T0), "artifact_not_found");
      expect((await s.artifact.getLatest(job, "cv"))!.refreshRequestedAt).toBeNull();
    } finally {
      await close();
    }
  });

  it("cancelRefresh clears both columns; with none open it returns nothing_to_cancel", async () => {
    const { s, close, job } = await setup("rr5@example.com");
    try {
      expectFail(await cancelRefresh(s, job, "research"), "nothing_to_cancel");
      expectOk(await requestRefresh(s, job, "research", { note: "hi" }, T0));
      expectOk(await cancelRefresh(s, job, "research"));
      const latest = (await s.artifact.getLatest(job, "research"))!;
      expect(refreshRequestOf(latest)).toBeNull();
      expectFail(await cancelRefresh(s, job, "nope"), "artifact_not_found");
    } finally {
      await close();
    }
  });

  it("a company-scoped request locks only the company row; a job-scoped request locks the opportunity row", async () => {
    const { s, close, job, company, opportunityId, companyId } = await setup("rr6@example.com");
    try {
      const calls: string[] = [];
      const spied: Scoped = {
        ...s,
        transaction: (fn) =>
          s.transaction((tx) =>
            fn({
              ...tx,
              opportunity: { ...tx.opportunity, lockById: (id: string) => (calls.push(`opportunity:${id}`), tx.opportunity.lockById(id)) },
              company: { ...tx.company, lockById: (id: string) => (calls.push(`company:${id}`), tx.company.lockById(id)) },
            }),
          ),
      };
      expectOk(await requestRefresh(spied, company, "company-research", { note: null }, T0));
      expect(calls).toEqual([`company:${companyId}`]);
      calls.length = 0;
      expectOk(await requestRefresh(spied, job, "research", { note: null }, T0));
      expect(calls).toEqual([`opportunity:${opportunityId}`]);
    } finally {
      await close();
    }
  });

  it("another user's scope returns not_found / artifact_not_found and writes nothing", async () => {
    const { s, db, close, job, company, opportunityId, companyId } = await setup("rr7@example.com");
    try {
      const other = scoped(db, (await createTestUser(db, "rr7b@example.com")).id);
      expectFail(await requestRefresh(other, job, "research", { note: "x" }, T0), "not_found");
      expectFail(await requestRefresh(other, company, "company-research", { note: "x" }, T0), "not_found");
      expectFail(await cancelRefresh(other, job, "research"), "not_found");
      expect(await listRefreshRequests(s, { opportunityId, companyId })).toEqual([]);
      expect(await listRefreshRequests(other, { opportunityId, companyId })).toEqual([]);
    } finally {
      await close();
    }
  });

  it("listRefreshRequests returns job requests before company requests and ignores older versions' requests", async () => {
    const { s, close, job, company, push, opportunityId, companyId } = await setup("rr8@example.com");
    try {
      expectOk(await push("people", "people_notes", "opportunity", "# People"));
      expectOk(await requestRefresh(s, company, "company-research", { note: "co" }, T0));
      expectOk(await requestRefresh(s, job, "research", { note: "old" }, T0));
      expectOk(await requestRefresh(s, job, "people", { note: "ppl" }, T0));
      expectOk(await push("research", "research", "opportunity", "# Research\nTwo"));
      let list = await listRefreshRequests(s, { opportunityId, companyId });
      expect(list.map((r) => `${r.scope}:${r.key}`)).toEqual(["opportunity:people", "company:company-research"]);
      expectOk(await requestRefresh(s, job, "research", { note: "new" }, T0));
      list = await listRefreshRequests(s, { opportunityId, companyId });
      expect(list.map((r) => `${r.scope}:${r.key}:${r.version}`)).toEqual([
        "opportunity:people:1",
        "opportunity:research:2",
        "company:company-research:1",
      ]);
    } finally {
      await close();
    }
  });
});
