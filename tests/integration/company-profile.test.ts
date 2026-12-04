import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedFeedSource, seedFeedItem } from "../helpers/feed";
import { expectOk } from "../helpers/result";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { loadCompanyOverviews } from "@/lib/companies/load";
import { loadCompanyProfile } from "@/lib/companies/profile";
import { createOpportunity } from "@/lib/pipeline/create";
import { moveOpportunity } from "@/lib/pipeline/move";

const at = (day: string) => new Date(`2026-11-${day}T12:00:00.000Z`);

async function setup() {
  const { db, close } = await makeTestDb();
  const s = scoped(db, (await createTestUser(db, `cprofile-${crypto.randomUUID()}@example.com`)).id);
  return { db, close, s };
}

async function overviewOf(s: Scoped, companyId: string) {
  return (await loadCompanyOverviews(s, at("20"))).find((company) => company.id === companyId)!;
}

describe("loadCompanyProfile", () => {
  it("adds people with one role, the Feed's open roles and job dates to the company's overview", async () => {
    const { s, close } = await setup();
    try {
      const source = await seedFeedSource(s);
      const companyId = source.companyId!;
      const company = (await s.company.getById(companyId))!;
      await s.company.update(companyId, { domain: "northwind.example", notesMd: "Met their design lead." });

      const applied = expectOk(await createOpportunity(s, { companyName: company.name, roleTitle: "Staff Product Designer" }, at("01")));
      const saved = expectOk(await createOpportunity(s, { companyName: company.name, roleTitle: "Researcher" }, at("02")));
      expectOk(await moveOpportunity(s, applied.id, { kind: "applied" }, at("10")));

      const dana = await s.person.insert({ companyId, name: "Dana Okafor", title: "Design Lead" });
      await s.person.insert({ companyId, name: "Sam Reyes" });
      await s.opportunityPerson.link({ opportunityId: applied.id, personId: dana.id, role: "interviewer" });
      await s.opportunityPerson.link({ opportunityId: saved.id, personId: dana.id, role: "hiring_manager" });

      const fresh = await seedFeedItem(s, source.id, { companyId, roleTitle: "Design Systems Designer", firstSeenAt: at("12") });
      const seen = await seedFeedItem(s, source.id, { companyId, roleTitle: "Lead Product Designer", state: "seen", firstSeenAt: at("05"), location: "Remote" });
      await seedFeedItem(s, source.id, { companyId, roleTitle: "Gone", firstSeenAt: at("06"), goneAt: at("07") });
      await seedFeedItem(s, source.id, { companyId, roleTitle: "Dismissed", state: "dismissed", firstSeenAt: at("08") });

      await s.artifact.insert({ opportunityId: null, companyId, stageId: null, key: "research", version: 1, kind: "research", title: "Company research", bodyMd: "# R", contentHash: "h1", sourceHash: null, origin: "pushed" });

      const profile = (await loadCompanyProfile(s, await overviewOf(s, companyId)))!;

      expect(profile.overview.id).toBe(companyId);
      expect(profile.websiteUrl).toBe("https://northwind.example/");
      expect(profile.notesMd).toBe("Met their design lead.");
      expect(profile.openRoles.map((role) => [role.id, role.isNew, role.location])).toEqual([
        [fresh.id, true, null],
        [seen.id, false, "Remote"],
      ]);
      expect(profile.jobs.map((job) => [job.roleTitle, job.stageLabel, job.closed, job.appliedAt?.toISOString() ?? null])).toEqual([
        ["Staff Product Designer", "Applied", false, at("10").toISOString()],
        ["Researcher", "Saved", false, null],
      ]);
      expect(profile.people.map((person) => [person.name, person.role, person.title])).toEqual([
        ["Dana Okafor", "hiring_manager", "Design Lead"],
        ["Sam Reyes", null, null],
      ]);
      // The document opens from one of the company's active jobs; which one is the overview's choice.
      expect(profile.research.map((doc) => [doc.key, doc.title])).toEqual([["research", "Company research"]]);
      expect([applied.slug, saved.slug]).toContain(profile.research[0].jobSlug);
      expect(profile.research[0].jobSlug).toBe(profile.overview.research[0].jobSlug);
    } finally {
      await close();
    }
  });

  it("a company with nothing but a job has empty lists, not errors", async () => {
    const { s, close } = await setup();
    try {
      const job = expectOk(await createOpportunity(s, { companyName: "Brightwater Games", roleTitle: "Product Designer" }, at("01")));
      const companyId = (await s.opportunity.getById(job.id))!.companyId;
      const profile = (await loadCompanyProfile(s, await overviewOf(s, companyId)))!;
      expect(profile.websiteUrl).toBeNull();
      expect(profile.notesMd).toBeNull();
      expect(profile.openRoles).toEqual([]);
      expect(profile.people).toEqual([]);
      expect(profile.research).toEqual([]);
      expect(profile.jobs).toHaveLength(1);
      expect(profile.overview.tracking).toBeNull();
    } finally {
      await close();
    }
  });

  it("is null for another user, even when handed this user's overview", async () => {
    const { db, s, close } = await setup();
    try {
      const job = expectOk(await createOpportunity(s, { companyName: "Northwind", roleTitle: "Product Designer" }, at("01")));
      const companyId = (await s.opportunity.getById(job.id))!.companyId;
      const overview = await overviewOf(s, companyId);
      const other = scoped(db, (await createTestUser(db, `cprofile-other-${crypto.randomUUID()}@example.com`)).id);
      expect(await loadCompanyProfile(other, overview)).toBeNull();
    } finally {
      await close();
    }
  });
});
