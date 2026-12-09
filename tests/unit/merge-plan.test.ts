import { describe, expect, it } from "vitest";
import { planMerge, previewSentence, renameKey, type MergePlanInput } from "@/lib/companies/merge-plan";
import type { CompanyAliasRow, CompanyRow, PersonRow } from "@/lib/db/scoped";

const T = new Date("2026-11-29T12:00:00.000Z");

function company(over: Partial<CompanyRow> & Pick<CompanyRow, "id" | "name" | "nameKey">): CompanyRow {
  return {
    userId: "u1",
    domain: null,
    careersUrl: null,
    atsKind: null,
    atsOrg: null,
    atsRegion: "us",
    size: null,
    industry: null,
    hq: null,
    notesMd: null,
    summary: null,
    logoAssetId: null,
    reviewSummaryMd: null,
    reviewRating: null,
    reviewSource: null,
    reviewCheckedAt: null,
    tracked: false,
    createdAt: T,
    updatedAt: T,
    ...over,
  };
}

function person(over: Partial<PersonRow> & Pick<PersonRow, "id" | "name">): PersonRow {
  return { userId: "u1", companyId: "c-src", title: null, linkedinUrl: null, email: null, notesMd: null, createdAt: T, updatedAt: T, ...over };
}

function alias(over: Partial<CompanyAliasRow> & Pick<CompanyAliasRow, "id" | "name" | "nameKey">): CompanyAliasRow {
  return { userId: "u1", companyId: "c-src", source: "rename", mergedCompanyId: null, createdAt: T, updatedAt: T, ...over };
}

const SOURCE = company({ id: "c-src", name: "Northwind Labs", nameKey: "northwindlabs" });
const TARGET = company({ id: "c-tgt", name: "Northwind", nameKey: "northwind" });

function input(over: Partial<MergePlanInput> = {}): MergePlanInput {
  return {
    source: SOURCE,
    target: TARGET,
    sourceJobs: [],
    sourcePeople: [],
    targetPeople: [],
    sourceDocuments: [],
    targetDocumentKeys: [],
    sourceAliases: [],
    targetAliasKeys: [],
    feed: { sourceHasSource: false, targetHasSource: false, itemsToMove: 0 },
    ...over,
  };
}

describe("planMerge: people", () => {
  it("people: same name after case folding and whitespace collapse with equal or one-empty LinkedIn and email combines; a conflicting LinkedIn or email does not combine and the person moves as is", () => {
    const plan = planMerge(
      input({
        targetPeople: [
          person({ id: "t1", companyId: "c-tgt", name: "Priya Raman", email: "priya@northwind.example" }),
          person({ id: "t2", companyId: "c-tgt", name: "Sam Lee", linkedinUrl: "https://www.linkedin.com/in/sam-lee" }),
        ],
        sourcePeople: [
          person({ id: "s1", name: "  priya   RAMAN ", email: "priya@northwind.example" }),
          person({ id: "s2", name: "Sam Lee", linkedinUrl: "https://www.linkedin.com/in/someone-else" }),
          person({ id: "s3", name: "Jordan Park" }),
        ],
      }),
    );
    expect(plan.peopleCombines.map((c) => [c.sourcePersonId, c.targetPersonId])).toEqual([["s1", "t1"]]);
    expect(plan.peopleMoves).toEqual(["s2", "s3"]);
  });

  it("a combine fills the target's empty title, LinkedIn and email, appends the source notes after a blank line, and never overwrites a non-empty target field", () => {
    const plan = planMerge(
      input({
        targetPeople: [person({ id: "t1", companyId: "c-tgt", name: "Priya Raman", title: "Recruiter", notesMd: "Met at the fair." })],
        sourcePeople: [
          person({ id: "s1", name: "Priya Raman", title: "Talent lead", linkedinUrl: "https://www.linkedin.com/in/priya", email: "p@x.example", notesMd: "Prefers email." }),
        ],
      }),
    );
    expect(plan.peopleCombines).toEqual([
      {
        sourcePersonId: "s1",
        targetPersonId: "t1",
        fill: { linkedinUrl: "https://www.linkedin.com/in/priya", email: "p@x.example" },
        notesAppend: "Prefers email.",
      },
    ]);
  });

  it("two source people matching one target person both combine into it", () => {
    const plan = planMerge(
      input({
        targetPeople: [person({ id: "t1", companyId: "c-tgt", name: "Priya Raman" })],
        sourcePeople: [person({ id: "s1", name: "Priya Raman" }), person({ id: "s2", name: "priya raman" })],
      }),
    );
    expect(plan.peopleCombines.map((c) => c.targetPersonId)).toEqual(["t1", "t1"]);
    expect(plan.peopleMoves).toEqual([]);
  });
});

describe("planMerge: documents", () => {
  it("documents: a key the target lacks moves with its own key; a colliding key moves as '<key>-2', then '-3' when '-2' is taken (by the target or by an earlier move)", () => {
    const plan = planMerge(
      input({
        sourceDocuments: [{ key: "research" }, { key: "people-notes" }, { key: "research-2" }],
        targetDocumentKeys: ["research", "fit-brief"],
      }),
    );
    expect(plan.documentMoves).toEqual([
      { key: "research", toKey: "research-3" },
      { key: "people-notes", toKey: "people-notes" },
      { key: "research-2", toKey: "research-2" },
    ]);
  });

  it("renameKey cuts a 99 character base so the result is at most 100 characters", () => {
    const base = "a".repeat(99);
    const renamed = renameKey(base, new Set([base]));
    expect(renamed.length).toBeLessThanOrEqual(100);
    expect(renamed.endsWith("-2")).toBe(true);
    expect(renameKey("research", new Set(["research", "research-2"]))).toBe("research-3");
  });
});

describe("planMerge: fields, ATS, aliases", () => {
  it("fields: the target's non-empty values stay, empty ones take the source's, notes append under 'From Northwind Labs:' (and when the target has none the notes become 'From Northwind Labs:' plus the source notes)", () => {
    const withNotes = planMerge(
      input({
        source: { ...SOURCE, domain: "labs.example", industry: "Robotics", notesMd: "Old notes." },
        target: { ...TARGET, domain: "northwind.example", notesMd: "Target notes." },
      }),
    );
    expect(withNotes.fields).toEqual({ industry: "Robotics", notesMd: "Target notes.\n\nFrom Northwind Labs:\n\nOld notes." });
    const noTargetNotes = planMerge(input({ source: { ...SOURCE, notesMd: "Old notes." } }));
    expect(noTargetNotes.fields).toEqual({ notesMd: "From Northwind Labs:\n\nOld notes." });
    expect(planMerge(input()).fields).toEqual({});
  });

  it("ATS kind, org and region come from the target when its kind is set, and as one unit from the source when it is not", () => {
    const keep = planMerge(
      input({
        source: { ...SOURCE, atsKind: "lever", atsOrg: "labs", atsRegion: "eu" },
        target: { ...TARGET, atsKind: "greenhouse", atsOrg: "northwind" },
      }),
    );
    expect(keep.fields).toEqual({});
    const take = planMerge(input({ source: { ...SOURCE, atsKind: "lever", atsOrg: "labs", atsRegion: "eu" } }));
    expect(take.fields).toEqual({ atsKind: "lever", atsOrg: "labs", atsRegion: "eu" });
  });

  it("review summary: text, rating, source and date move as one unit onto a target without a summary; a target with one keeps all four of its own", () => {
    const review = { reviewSummaryMd: "Kind managers, slow promotions.", reviewRating: 3.8, reviewSource: "Two former designers", reviewCheckedAt: T };
    const take = planMerge(input({ source: { ...SOURCE, ...review } }));
    expect(take.fields).toEqual(review);
    const keep = planMerge(
      input({
        source: { ...SOURCE, ...review },
        target: { ...TARGET, reviewSummaryMd: "Long hours before launches.", reviewRating: null, reviewSource: null, reviewCheckedAt: null },
      }),
    );
    expect(keep.fields).toEqual({});
    // A rating without a summary text is not a summary to move.
    const ratingOnly = planMerge(input({ source: { ...SOURCE, reviewRating: 4.2 } }));
    expect(ratingOnly.fields).toEqual({});
  });

  it("move_source: the careers link and ATS fields come from the source as one unit, even when the target's kind is set, because the scanner reads the board from the company row", () => {
    const plan = planMerge(
      input({
        source: { ...SOURCE, careersUrl: "https://boards.greenhouse.io/nwlabs", atsKind: "greenhouse", atsOrg: "nwlabs", atsRegion: "us" },
        target: { ...TARGET, careersUrl: null, atsKind: "lever", atsOrg: "northwind", atsRegion: "eu" },
        feed: { sourceHasSource: true, targetHasSource: false, itemsToMove: 0 },
      }),
    );
    expect(plan.feed).toBe("move_source");
    expect(plan.fields).toEqual({ careersUrl: "https://boards.greenhouse.io/nwlabs", atsKind: "greenhouse", atsOrg: "nwlabs", atsRegion: "us" });
  });

  it("aliases: the source name and each of its aliases are added; one whose key equals the target's own name key or an alias the target already has is skipped", () => {
    const plan = planMerge(
      input({
        sourceAliases: [
          alias({ id: "a1", name: "NW Labs", nameKey: "nwlabs" }),
          alias({ id: "a2", name: "Northwind", nameKey: "northwind" }),
          alias({ id: "a3", name: "Northwind Research", nameKey: "northwindresearch" }),
        ],
        targetAliasKeys: ["northwindresearch"],
      }),
    );
    expect(plan.aliasesToAdd).toEqual([
      { name: "Northwind Labs", nameKey: "northwindlabs" },
      { name: "NW Labs", nameKey: "nwlabs" },
    ]);
  });
});

describe("planMerge: feed and preview", () => {
  it("feed cases: only the source tracked is 'move_source'; both is 'keep_target_source'; the target only or neither is 'none'", () => {
    const feed = (sourceHasSource: boolean, targetHasSource: boolean) =>
      planMerge(input({ feed: { sourceHasSource, targetHasSource, itemsToMove: 0 } })).feed;
    expect(feed(true, false)).toBe("move_source");
    expect(feed(true, true)).toBe("keep_target_source");
    expect(feed(false, true)).toBe("none");
    expect(feed(false, false)).toBe("none");
  });

  it("previewSentence for 3 jobs, 4 people with 1 combined, 2 documents with 1 renamed", () => {
    expect(
      previewSentence({
        targetName: "Northwind",
        sourceName: "Northwind Labs",
        jobs: 3,
        people: 4,
        combined: 1,
        documents: 2,
        renamed: [{ from: "research", to: "research-2" }],
        feedItems: 0,
      }),
    ).toBe(
      "Moves 3 jobs, 4 people (1 matches someone already at Northwind and is combined) and 2 research documents (1 renamed research-2). Northwind Labs becomes an alias.",
    );
  });

  it("previewSentence with nothing to combine or rename drops both parentheticals; singular forms; nothing at all reads 'Moves nothing.'; feed items append the tracked roles sentence", () => {
    const base = { targetName: "Northwind", sourceName: "Northwind Labs", combined: 0, renamed: [], feedItems: 0 };
    expect(previewSentence({ ...base, jobs: 1, people: 1, documents: 1 })).toBe(
      "Moves 1 job, 1 person and 1 research document. Northwind Labs becomes an alias.",
    );
    expect(previewSentence({ ...base, jobs: 0, people: 0, documents: 0 })).toBe("Moves nothing. Northwind Labs becomes an alias.");
    expect(previewSentence({ ...base, jobs: 2, people: 0, documents: 0, feedItems: 12 })).toBe(
      "Moves 2 jobs. Northwind Labs becomes an alias. Its 12 tracked roles move too.",
    );
  });

  it("the plan's preview matches previewSentence and counts a combined person in the people total", () => {
    const plan = planMerge(
      input({
        sourceJobs: [
          { id: "j1", slug: "a", roleTitle: "Designer", location: null },
          { id: "j2", slug: "b", roleTitle: "Researcher", location: null },
        ],
        targetPeople: [person({ id: "t1", companyId: "c-tgt", name: "Priya Raman" })],
        sourcePeople: [person({ id: "s1", name: "Priya Raman" }), person({ id: "s2", name: "Jordan Park" })],
        sourceDocuments: [{ key: "research" }],
        targetDocumentKeys: ["research"],
        feed: { sourceHasSource: true, targetHasSource: false, itemsToMove: 5 },
      }),
    );
    expect(plan.jobIds).toEqual(["j1", "j2"]);
    expect(plan.preview).toEqual({
      jobs: 2,
      people: 2,
      combined: 1,
      documents: 1,
      renamed: [{ from: "research", to: "research-2" }],
      sentence:
        "Moves 2 jobs, 2 people (1 matches someone already at Northwind and is combined) and 1 research document (1 renamed research-2). Northwind Labs becomes an alias. Its 5 tracked roles move too.",
    });
  });

  it("the planner is pure: calling it twice with the same input gives equal results and mutates nothing", () => {
    const i = input({
      sourcePeople: [person({ id: "s1", name: "Priya Raman" })],
      targetPeople: [person({ id: "t1", companyId: "c-tgt", name: "Priya Raman" })],
      sourceDocuments: [{ key: "research" }],
      targetDocumentKeys: ["research"],
    });
    const frozen = JSON.stringify(i);
    expect(planMerge(i)).toEqual(planMerge(i));
    expect(JSON.stringify(i)).toBe(frozen);
  });
});
