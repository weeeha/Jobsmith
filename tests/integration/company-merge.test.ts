import { afterEach, describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { mergeCompanies, previewMerge, NO_FEED, type FeedMergePort } from "@/lib/companies/merge";
import { eventText } from "@/lib/pipeline/event-text";
import { dedupeHash } from "@/lib/intake/dedupe";
import { expectOk, expectFail } from "../helpers/result";

const NOW = new Date("2026-11-29T12:00:00.000Z");

afterEach(() => vi.restoreAllMocks());

async function setup() {
  const { db, close } = await makeTestDb();
  const s = scoped(db, (await createTestUser(db, `merge-${crypto.randomUUID()}@example.com`)).id);
  return { db, close, s };
}

async function job(s: Scoped, companyName: string, roleTitle: string) {
  const created = expectOk(await createOpportunity(s, { companyName, roleTitle }, NOW));
  return (await s.opportunity.getById(created.id))!;
}

async function doc(s: Scoped, companyId: string, key: string, version: number, title = `${key} v${version}`) {
  return s.artifact.insert({
    opportunityId: null,
    companyId,
    stageId: null,
    key,
    version,
    kind: "research",
    title,
    bodyMd: `# ${title}`,
    contentHash: `${key}-${version}`,
    sourceHash: null,
    origin: "pushed",
  });
}

// Two fictional companies: Northwind Labs (source) merges into Northwind (target).
async function seedPair(s: Scoped) {
  const labsJob1 = await job(s, "Northwind Labs", "Product Designer");
  const labsJob2 = await job(s, "Northwind Labs", "Researcher");
  const nwJob = await job(s, "Northwind", "Engineer");
  const source = (await s.company.getById(labsJob1.companyId))!;
  const target = (await s.company.getById(nwJob.companyId))!;
  return { source, target, labsJob1, labsJob2, nwJob };
}

describe("mergeCompanies", () => {
  it("moves every job to the target, recomputes dedupe_hash with the target's name, and writes one company_merged event per moved job with meta { fromCompanyId, fromName, toCompanyId, toName, counts, renamedKeys } shown on its timeline", async () => {
    const { s, close } = await setup();
    try {
      const { source, target, labsJob1, labsJob2 } = await seedPair(s);
      await doc(s, source.id, "research", 1);
      await doc(s, target.id, "research", 1);
      const result = expectOk(await mergeCompanies(s, { sourceId: source.id, targetId: target.id }, { now: NOW }));
      expect(result).toEqual({
        counts: { jobs: 2, people: 0, combinedPeople: 0, documents: 1, feedItems: 0 },
        renamed: [{ from: "research", to: "research-2" }],
        targetId: target.id,
      });
      for (const before of [labsJob1, labsJob2]) {
        const after = (await s.opportunity.getById(before.id))!;
        expect(after.companyId).toBe(target.id);
        expect(after.dedupeHash).toBe(dedupeHash({ companyName: "Northwind", roleTitle: before.roleTitle, location: before.location }));
        const events = (await s.event.listForOpportunity(before.id)).filter((e) => e.kind === "company_merged");
        expect(events).toHaveLength(1);
        expect(events[0].meta).toEqual({
          fromCompanyId: source.id,
          fromName: "Northwind Labs",
          toCompanyId: target.id,
          toName: "Northwind",
          counts: { jobs: 2, people: 0, documents: 1 },
          renamedKeys: [{ from: "research", to: "research-2" }],
        });
        expect(events[0].occurredAt.toISOString()).toBe(NOW.toISOString());
        expect(eventText(events[0])).toBe("Merged Northwind Labs into Northwind: 2 jobs, 0 people and 1 document moved. research became research-2.");
      }
    } finally {
      await close();
    }
  });

  it("a job's slug and stage state do not change", async () => {
    const { s, close } = await setup();
    try {
      const { source, target, labsJob1 } = await seedPair(s);
      expectOk(await mergeCompanies(s, { sourceId: source.id, targetId: target.id }, { now: NOW }));
      const after = (await s.opportunity.getById(labsJob1.id))!;
      expect([after.slug, after.currentStageId, after.status]).toEqual([labsJob1.slug, labsJob1.currentStageId, labsJob1.status]);
    } finally {
      await close();
    }
  });

  it("people: unmatched people move; a matching person is combined (fields filled, notes appended after a blank line, job links repointed, where both were linked to one job the target's link and role stay) and the source person row is deleted", async () => {
    const { s, close } = await setup();
    try {
      const { source, target, labsJob1, nwJob } = await seedPair(s);
      const tPriya = await s.person.insert({ companyId: target.id, name: "Priya Raman", notesMd: "Met at the fair." });
      const sPriya = await s.person.insert({ companyId: source.id, name: "priya raman", email: "priya@northwind.example", notesMd: "Prefers email." });
      const sJordan = await s.person.insert({ companyId: source.id, name: "Jordan Park" });
      await s.opportunityPerson.link({ opportunityId: labsJob1.id, personId: sPriya.id, role: "recruiter" });
      await s.opportunityPerson.link({ opportunityId: nwJob.id, personId: tPriya.id, role: "hiring_manager" });
      await s.opportunityPerson.link({ opportunityId: labsJob1.id, personId: sJordan.id, role: "interviewer" });
      const result = expectOk(await mergeCompanies(s, { sourceId: source.id, targetId: target.id }, { now: NOW }));
      expect(result.counts).toMatchObject({ people: 2, combinedPeople: 1 });
      expect(await s.person.getById(sPriya.id)).toBeNull();
      expect(await s.person.getById(tPriya.id)).toMatchObject({ email: "priya@northwind.example", notesMd: "Met at the fair.\n\nPrefers email." });
      expect((await s.person.getById(sJordan.id))?.companyId).toBe(target.id);
      const links = await s.opportunityPerson.listForOpportunity(labsJob1.id);
      expect(links.map((l) => [l.person.id, l.role]).sort()).toEqual([[sJordan.id, "interviewer"], [tPriya.id, "recruiter"]].sort());
    } finally {
      await close();
    }
  });

  it("double combine onto one job: two source people both matching target person T, one of them linked to job J where T is also linked, leave exactly one opportunity_person row for (J, T) with T's role, and both source rows deleted", async () => {
    const { s, close } = await setup();
    try {
      const { source, target, labsJob1 } = await seedPair(s);
      // J is a source job; T is linked to it too (a person can be linked across companies).
      const t = await s.person.insert({ companyId: target.id, name: "Priya Raman" });
      const s1 = await s.person.insert({ companyId: source.id, name: "Priya Raman" });
      const s2 = await s.person.insert({ companyId: source.id, name: "PRIYA  RAMAN" });
      await s.opportunityPerson.link({ opportunityId: labsJob1.id, personId: t.id, role: "hiring_manager" });
      await s.opportunityPerson.link({ opportunityId: labsJob1.id, personId: s1.id, role: "recruiter" });
      await s.opportunityPerson.link({ opportunityId: labsJob1.id, personId: s2.id, role: "other" });
      expectOk(await mergeCompanies(s, { sourceId: source.id, targetId: target.id }, { now: NOW }));
      const links = (await s.opportunityPerson.listAll()).filter((l) => l.opportunityId === labsJob1.id);
      expect(links.map((l) => [l.personId, l.role])).toEqual([[t.id, "hiring_manager"]]);
      expect(await s.person.getById(s1.id)).toBeNull();
      expect(await s.person.getById(s2.id)).toBeNull();
    } finally {
      await close();
    }
  });

  it("documents: a key the target lacks moves with every version; a colliding key moves as research-2 with all its versions and titles unchanged; the renames are in the event meta", async () => {
    const { s, close } = await setup();
    try {
      const { source, target } = await seedPair(s);
      await doc(s, source.id, "research", 1, "Labs research");
      await doc(s, source.id, "research", 2, "Labs research again");
      await doc(s, source.id, "people-notes", 1);
      await doc(s, target.id, "research", 1, "Northwind research");
      expectOk(await mergeCompanies(s, { sourceId: source.id, targetId: target.id }, { now: NOW }));
      const moved = await s.artifact.listVersions({ companyId: target.id }, "research-2");
      expect(moved.map((v) => [v.version, v.title])).toEqual([[1, "Labs research"], [2, "Labs research again"]]);
      expect((await s.artifact.listVersions({ companyId: target.id }, "research")).map((v) => v.title)).toEqual(["Northwind research"]);
      expect((await s.artifact.listVersions({ companyId: target.id }, "people-notes")).length).toBe(1);
    } finally {
      await close();
    }
  });

  it("fields and notes follow the planner; ATS fields follow the planner", async () => {
    const { s, close } = await setup();
    try {
      const { source, target } = await seedPair(s);
      await s.company.update(source.id, { industry: "Robotics", notesMd: "Old notes.", atsKind: "lever", atsOrg: "labs", atsRegion: "eu" });
      await s.company.update(target.id, { domain: "northwind.example" });
      expectOk(await mergeCompanies(s, { sourceId: source.id, targetId: target.id }, { now: NOW }));
      expect(await s.company.getById(target.id)).toMatchObject({
        domain: "northwind.example",
        industry: "Robotics",
        notesMd: "From Northwind Labs:\n\nOld notes.",
        atsKind: "lever",
        atsOrg: "labs",
        atsRegion: "eu",
      });
    } finally {
      await close();
    }
  });

  it("aliases: the source's name and aliases become the target's with source 'merge' and merged_company_id set to the source id; the source row is deleted last", async () => {
    const { s, close } = await setup();
    try {
      const { source, target } = await seedPair(s);
      await s.companyAlias.insert({ companyId: source.id, name: "NW Labs", nameKey: "nwlabs", source: "rename" });
      expectOk(await mergeCompanies(s, { sourceId: source.id, targetId: target.id }, { now: NOW }));
      const aliases = await s.companyAlias.listForCompany(target.id);
      expect(aliases.map((a) => [a.nameKey, a.source, a.mergedCompanyId]).sort()).toEqual(
        [["northwindlabs", "merge", source.id], ["nwlabs", "merge", source.id]].sort(),
      );
      expect(await s.company.getById(source.id)).toBeNull();
      // A new posting under the old name lands on the merged company.
      const later = await job(s, "Northwind Labs", "Design Lead");
      expect(later.companyId).toBe(target.id);
    } finally {
      await close();
    }
  });

  it("previewMerge returns the sentence the write then matches: counts equal the write's counts", async () => {
    const { s, close } = await setup();
    try {
      const { source, target } = await seedPair(s);
      await s.person.insert({ companyId: target.id, name: "Priya Raman" });
      await s.person.insert({ companyId: source.id, name: "Priya Raman" });
      await s.person.insert({ companyId: source.id, name: "Jordan Park" });
      await doc(s, source.id, "research", 1);
      await doc(s, target.id, "research", 1);
      const preview = expectOk(await previewMerge(s, { sourceId: source.id, targetId: target.id }));
      expect(preview.sentence).toBe(
        "Moves 2 jobs, 2 people (1 matches someone already at Northwind and is combined) and 1 research document (1 renamed research-2). Northwind Labs becomes an alias.",
      );
      expect([preview.sourceName, preview.targetName]).toEqual(["Northwind Labs", "Northwind"]);
      const written = expectOk(await mergeCompanies(s, { sourceId: source.id, targetId: target.id }, { now: NOW }));
      expect(written.counts).toEqual(preview.counts);
    } finally {
      await close();
    }
  });

  it("lock order: the source's opportunities by id, then both company rows by id ascending", async () => {
    const { s, close } = await setup();
    try {
      const { source, target } = await seedPair(s);
      const calls: string[] = [];
      const spying: Scoped = {
        ...s,
        transaction: (fn) =>
          s.transaction((tx) =>
            fn({
              ...tx,
              opportunity: {
                ...tx.opportunity,
                lockAllForCompany: async (id: string) => {
                  calls.push(`jobs:${id}`);
                  return tx.opportunity.lockAllForCompany(id);
                },
              },
              company: {
                ...tx.company,
                lockById: async (id: string) => {
                  calls.push(`company:${id}`);
                  return tx.company.lockById(id);
                },
              },
            }),
          ),
      };
      expectOk(await mergeCompanies(spying, { sourceId: source.id, targetId: target.id }, { now: NOW }));
      const [low, high] = [source.id, target.id].sort();
      expect(calls).toEqual([`jobs:${source.id}`, `company:${low}`, `company:${high}`]);
    } finally {
      await close();
    }
  });

  it("a concurrent add under the old name ends on the target whichever transaction runs first", async () => {
    const { s, close } = await setup();
    try {
      const { source, target } = await seedPair(s);
      const [merged, added] = await Promise.all([
        mergeCompanies(s, { sourceId: source.id, targetId: target.id }, { now: NOW }),
        createOpportunity(s, { companyName: "Northwind Labs", roleTitle: "Design Lead" }, NOW),
      ]);
      expectOk(merged);
      const created = expectOk(added);
      expect((await s.opportunity.getById(created.id))?.companyId).toBe(target.id);
      expect(await s.company.getById(source.id)).toBeNull();
    } finally {
      await close();
    }
  });

  it("one failure rolls everything back: a port that throws leaves both companies, their jobs, people, documents and aliases untouched", async () => {
    const { s, close } = await setup();
    try {
      const { source, target, labsJob1 } = await seedPair(s);
      const person = await s.person.insert({ companyId: source.id, name: "Jordan Park" });
      await doc(s, source.id, "research", 1);
      await s.companyAlias.insert({ companyId: source.id, name: "NW Labs", nameKey: "nwlabs", source: "rename" });
      const throwing: FeedMergePort = {
        inspect: NO_FEED.inspect,
        apply: async () => {
          throw new Error("feed boom");
        },
      };
      await expect(mergeCompanies(s, { sourceId: source.id, targetId: target.id }, { now: NOW, port: throwing })).rejects.toThrow("feed boom");
      expect(await s.company.getById(source.id)).not.toBeNull();
      expect((await s.opportunity.getById(labsJob1.id))?.companyId).toBe(source.id);
      expect((await s.person.getById(person.id))?.companyId).toBe(source.id);
      expect((await s.artifact.listVersions({ companyId: source.id }, "research")).length).toBe(1);
      expect((await s.companyAlias.listForCompany(source.id)).length).toBe(1);
      expect((await s.event.listForOpportunity(labsJob1.id)).some((e) => e.kind === "company_merged")).toBe(false);
    } finally {
      await close();
    }
  });

  it("same company id returns same_company; a source or target that vanished returns not_found and changes nothing; another user's id is not_found", async () => {
    const { db, s, close } = await setup();
    try {
      const { source, target } = await seedPair(s);
      expectFail(await mergeCompanies(s, { sourceId: source.id, targetId: source.id }), "same_company");
      expectFail(await mergeCompanies(s, { sourceId: crypto.randomUUID(), targetId: target.id }), "not_found");
      expectFail(await previewMerge(s, { sourceId: source.id, targetId: crypto.randomUUID() }), "not_found");
      const other = scoped(db, (await createTestUser(db, "merge-other@example.com")).id);
      expectFail(await mergeCompanies(other, { sourceId: source.id, targetId: target.id }), "not_found");
      expect(await s.company.getById(source.id)).not.toBeNull();
    } finally {
      await close();
    }
  });

  it("a [merge] log line holds company ids and counts and no names", async () => {
    const { s, close } = await setup();
    try {
      const { source, target } = await seedPair(s);
      const spy = vi.spyOn(console, "info").mockImplementation(() => {});
      expectOk(await mergeCompanies(s, { sourceId: source.id, targetId: target.id }, { now: NOW, requestId: "req-1" }));
      const lines = spy.mock.calls.filter((c) => c[0] === "[merge]");
      expect(lines).toHaveLength(1);
      expect(JSON.parse(String(lines[0][1]))).toEqual({
        requestId: "req-1",
        source: source.id,
        target: target.id,
        jobs: 2,
        people: 0,
        combined: 0,
        documents: 0,
        feed: 0,
      });
      expect(JSON.stringify(lines)).not.toContain("Northwind");
    } finally {
      await close();
    }
  });
});

describe("mergeCompanies people fill", () => {
  it("two source people combining into one target person: the first fills the blank title and the second never overwrites it", async () => {
    const { s, close } = await setup();
    try {
      const { source, target } = await seedPair(s);
      const t = await s.person.insert({ companyId: target.id, name: "Priya Raman" });
      await s.person.insert({ companyId: source.id, name: "Priya Raman", title: "Recruiter" });
      await s.person.insert({ companyId: source.id, name: "priya raman", title: "Talent lead", email: "priya@northwind.example" });
      expectOk(await mergeCompanies(s, { sourceId: source.id, targetId: target.id }, { now: NOW }));
      expect(await s.person.getById(t.id)).toMatchObject({ title: "Recruiter", email: "priya@northwind.example" });
    } finally {
      await close();
    }
  });
});
