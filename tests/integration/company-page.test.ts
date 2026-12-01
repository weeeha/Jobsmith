import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { moveOpportunity } from "@/lib/pipeline/move";
import { closeOpportunity } from "@/lib/pipeline/close";
import { loadCompanyPage } from "@/lib/companies/page";
import { expectOk } from "../helpers/result";

const at = (iso: string) => new Date(`2026-11-${iso}T12:00:00.000Z`);

async function setup() {
  const { db, close } = await makeTestDb();
  const s = scoped(db, (await createTestUser(db, `cpage-${crypto.randomUUID()}@example.com`)).id);
  return { db, close, s };
}

async function job(s: Scoped, roleTitle: string, when: Date) {
  return expectOk(await createOpportunity(s, { companyName: "Northwind", roleTitle }, when));
}

describe("loadCompanyPage", () => {
  it("jobs: active ones first by last activity (newest first), then closed ones newest closed first; stageLabel is the stage label or 'Closed · Rejected' (reason label)", async () => {
    const { s, close } = await setup();
    try {
      const a = await job(s, "Product Designer", at("01"));
      const b = await job(s, "Researcher", at("02"));
      const c = await job(s, "Engineer", at("03"));
      const d = await job(s, "Writer", at("04"));
      expectOk(await moveOpportunity(s, a.id, { kind: "applied" }, at("10")));
      expectOk(await closeOpportunity(s, c.id, "rejected", at("05")));
      expectOk(await closeOpportunity(s, d.id, "withdrawn", at("06")));
      const companyId = (await s.opportunity.getById(a.id))!.companyId;
      const page = (await loadCompanyPage(s, companyId))!;
      expect(page.jobs.map((j) => [j.roleTitle, j.status, j.stageLabel])).toEqual([
        ["Product Designer", "active", "Applied"],
        ["Researcher", "active", "Saved"],
        ["Writer", "closed", "Closed · Withdrawn"],
        ["Engineer", "closed", "Closed · Rejected"],
      ]);
      expect(page.jobs[0].slug).toBe(a.slug);
      expect(b.slug).toBe(page.jobs[1].slug);
    } finally {
      await close();
    }
  });

  it("appliedAt is the Applied stage's entered_at, null for a job never applied; lastActivityAt is the newest event; addedAt is when the job was added", async () => {
    const { s, close } = await setup();
    try {
      const a = await job(s, "Product Designer", at("01"));
      const b = await job(s, "Researcher", at("02"));
      expectOk(await moveOpportunity(s, a.id, { kind: "applied" }, at("10")));
      const companyId = (await s.opportunity.getById(a.id))!.companyId;
      const page = (await loadCompanyPage(s, companyId))!;
      const rowA = page.jobs.find((j) => j.slug === a.slug)!;
      const rowB = page.jobs.find((j) => j.slug === b.slug)!;
      expect(rowA.appliedAt?.toISOString()).toBe(at("10").toISOString());
      expect(rowA.lastActivityAt?.toISOString()).toBe(at("10").toISOString());
      expect(rowB.appliedAt).toBeNull();
      expect(rowB.lastActivityAt?.toISOString()).toBe(at("02").toISOString());
      expect(rowB.addedAt).toBeInstanceOf(Date);
    } finally {
      await close();
    }
  });

  it("people carry one entry per linked job with the job's role title and the person's role", async () => {
    const { s, close } = await setup();
    try {
      const a = await job(s, "Product Designer", at("01"));
      const b = await job(s, "Researcher", at("02"));
      const companyId = (await s.opportunity.getById(a.id))!.companyId;
      const priya = await s.person.insert({ companyId, name: "Priya Raman" });
      const sam = await s.person.insert({ companyId, name: "Sam Lee" });
      await s.opportunityPerson.link({ opportunityId: a.id, personId: priya.id, role: "recruiter" });
      await s.opportunityPerson.link({ opportunityId: b.id, personId: priya.id, role: "interviewer" });
      const page = (await loadCompanyPage(s, companyId))!;
      const p = page.people.find((x) => x.person.id === priya.id)!;
      expect(p.jobs.map((j) => [j.roleTitle, j.role]).sort()).toEqual([["Product Designer", "recruiter"], ["Researcher", "interviewer"]]);
      expect(page.people.find((x) => x.person.id === sam.id)!.jobs).toEqual([]);
    } finally {
      await close();
    }
  });

  it("documents are the company's latest versions of the company kinds; aliases are listed", async () => {
    const { s, close } = await setup();
    try {
      const a = await job(s, "Product Designer", at("01"));
      const companyId = (await s.opportunity.getById(a.id))!.companyId;
      for (const version of [1, 2]) {
        await s.artifact.insert({ opportunityId: null, companyId, stageId: null, key: "research", version, kind: "research", title: `R${version}`, bodyMd: "# R", contentHash: `h${version}`, sourceHash: null, origin: "pushed" });
      }
      await s.artifact.insert({ opportunityId: a.id, companyId: null, stageId: null, key: "cv", version: 1, kind: "cv", title: "CV", bodyMd: "# CV", contentHash: "cv", sourceHash: null, origin: "pushed" });
      await s.companyAlias.insert({ companyId, name: "Northwind Labs", nameKey: "northwindlabs", source: "merge" });
      const page = (await loadCompanyPage(s, companyId))!;
      expect(page.documents.map((d) => [d.key, d.version])).toEqual([["research", 2]]);
      expect(page.aliases.map((x) => x.name)).toEqual(["Northwind Labs"]);
      expect(page.company.name).toBe("Northwind");
    } finally {
      await close();
    }
  });

  it("an unknown company id and another user's id return null", async () => {
    const { db, s, close } = await setup();
    try {
      const a = await job(s, "Product Designer", at("01"));
      const companyId = (await s.opportunity.getById(a.id))!.companyId;
      expect(await loadCompanyPage(s, crypto.randomUUID())).toBeNull();
      const other = scoped(db, (await createTestUser(db, "cpage-other@example.com")).id);
      expect(await loadCompanyPage(other, companyId)).toBeNull();
    } finally {
      await close();
    }
  });
});
