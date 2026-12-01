import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { packRef, packSchema, parsePack } from "@/lib/packs/schema";
import validMinimal from "../fixtures/packs/valid-minimal.json";
import hiddenKind from "../fixtures/packs/hidden-kind.json";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function base(): Json {
  return structuredClone(validMinimal) as Json;
}

function issuesOf(raw: unknown) {
  const result = parsePack(raw);
  if (result.ok) throw new Error("expected the pack to fail");
  return result.issues;
}

const middle = ["recruiter_screen", "hiring_manager", "portfolio_case", "panel_final"];
const long = (n: number) => "x".repeat(n);

const cases: [string, (p: Json) => void, string, string][] = [
  ["a missing fixed stage", (p) => delete p.stages.offer, "stages.offer", "required"],
  ["an extra stage key", (p) => (p.stages.extra = p.stages.offer), "stages", "unknown key: extra"],
  ["another schema id", (p) => (p.schema = "jobsmith-pack/v2"), "schema", 'must be "jobsmith-pack/v1"'],
  ["an uppercase id", (p) => (p.id = "Ab"), "id", "lowercase words joined by hyphens, 3 to 40 characters"],
  ["a 41 character id", (p) => (p.id = "a".repeat(41)), "id", "lowercase words joined by hyphens, 3 to 40 characters"],
  ["version 0", (p) => (p.version = 0), "version", "a whole number from 1 to 9999"],
  ["version 10000", (p) => (p.version = 10000), "version", "a whole number from 1 to 9999"],
  ["version 1.5", (p) => (p.version = 1.5), "version", "a whole number from 1 to 9999"],
  ["a 41 character name", (p) => (p.name = long(41)), "name", "at most 40 characters"],
  ["a 161 character description", (p) => (p.description = long(161)), "description", "at most 160 characters"],
  ["a 25 character column", (p) => (p.stages.panel_final.column = long(25)), "stages.panel_final.column", "at most 24 characters"],
  ["an empty label", (p) => (p.stages.panel_final.label = ""), "stages.panel_final.label", "1 to 40 characters"],
  ["a renamed Saved", (p) => (p.stages.saved.label = "Inbox"), "stages.saved.label", "must be Saved"],
  ["a renamed Applied column", (p) => (p.stages.applied.column = "Sent"), "stages.applied.column", "must be Applied"],
  ["a hidden Offer", (p) => (p.stages.offer.hidden = true), "stages.offer.hidden", "cannot be hidden"],
  [
    "labels that differ only by case",
    (p) => {
      p.stages.hiring_manager.label = "Tech";
      p.stages.panel_final.label = "tech";
    },
    "stages.panel_final.label",
    "duplicates another stage label",
  ],
  [
    "every middle stage hidden",
    (p) => middle.forEach((k) => (p.stages[k].hidden = true)),
    "stages",
    "at least one of the four middle stages must stay visible",
  ],
  ["one seniority level", (p) => (p.seniority = [p.seniority[0]]), "seniority", "2 to 9 levels"],
  ["a duplicate level", (p) => (p.seniority = [p.seniority[1], p.seniority[1]]), "seniority.1.value", "duplicate level"],
  ["an unknown level", (p) => (p.seniority[0].value = "intern"), "seniority.0.value", "not a known level"],
  ["13 title suggestions", (p) => (p.titleSuggestions = Array.from({ length: 13 }, (_, i) => `t${i}`)), "titleSuggestions", "at most 12 entries"],
  ["a 1001 character scoring addendum", (p) => (p.prompts.scoreFit = long(1001)), "prompts.scoreFit", "at most 1000 characters"],
  ["a 1501 character cover letter addendum", (p) => (p.prompts.generate.coverLetter = long(1501)), "prompts.generate.coverLetter", "at most 1500 characters"],
  ["a 1501 character call card addendum", (p) => (p.prompts.callCard = long(1501)), "prompts.callCard", "at most 1500 characters"],
  ["a question count of 3", (p) => (p.prep.questionCounts.recruiter_screen = 3), "prep.questionCounts.recruiter_screen", "4 to 20"],
  ["a question count of 21", (p) => (p.prep.questionCounts.recruiter_screen = 21), "prep.questionCounts.recruiter_screen", "4 to 20"],
  ["nine sections", (p) => (p.prep.sections.hiring_manager = Array.from({ length: 9 }, (_, i) => `s${i}`)), "prep.sections.hiring_manager", "at most 8 sections"],
  ["a 61 character section", (p) => (p.prep.sections.hiring_manager = [long(61)]), "prep.sections.hiring_manager.0", "at most 60 characters"],
  ["nine seed jobs", (p) => (p.seed.jobs = Array.from({ length: 9 }, () => structuredClone(p.seed.jobs[0]))), "seed.jobs", "at most 8 jobs"],
  ["a pay field on a seed job", (p) => (p.seed.jobs[0].compMin = 100), "seed.jobs.0", "unknown key: compMin"],
  ["inDays 15", (p) => (p.seed.jobs[0].schedule = { inDays: 15, format: "video" }), "seed.jobs.0.schedule.inDays", "1 to 14"],
  [
    "four seed people",
    (p) => (p.seed.jobs[0].people = Array.from({ length: 4 }, (_, i) => ({ name: `P${i}`, role: "other" }))),
    "seed.jobs.0.people",
    "at most 3 people",
  ],
  ["three seed notes", (p) => (p.seed.jobs[0].notes = ["a", "b", "c"]), "seed.jobs.0.notes", "at most 2 notes of 300 characters"],
  ["a 301 character seed note", (p) => (p.seed.jobs[0].notes = [long(301)]), "seed.jobs.0.notes", "at most 2 notes of 300 characters"],
];

describe("parsePack", () => {
  it.each(cases)("rejects %s", (_name, mutate, pathText, message) => {
    const pack = base();
    mutate(pack);
    expect(issuesOf(pack)).toContainEqual({ path: pathText, message });
  });

  it("fills the defaults for hidden and every prompts string", () => {
    const pack = base();
    for (const kind of Object.keys(pack.stages)) delete pack.stages[kind].hidden;
    delete pack.prompts;
    const result = parsePack(pack);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pack.stages.panel_final.hidden).toBe(false);
    expect(result.pack.prompts).toEqual({
      extractPosting: "",
      scoreFit: "",
      generate: { fitBrief: "", tailoredCv: "", coverLetter: "", questionBank: "" },
      callCard: "",
      research: "",
    });
  });

  it("accepts a pack with a hidden middle kind", () => {
    const result = parsePack(hiddenKind);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.pack.stages.portfolio_case.hidden).toBe(true);
  });

  it("accepts a pack with no seed", () => {
    const pack = base();
    delete pack.seed;
    expect(parsePack(pack).ok).toBe(true);
  });

  it("names the fixture with packRef", () => {
    const result = parsePack(validMinimal);
    expect(result.ok).toBe(true);
    if (result.ok) expect(packRef(result.pack)).toBe("valid-minimal@1");
  });

  it("keeps packs/schema.json equal to the generated JSON Schema", () => {
    const file = readFileSync(path.resolve(__dirname, "../../packs/schema.json"), "utf8");
    expect(file).toBe(`${JSON.stringify(z.toJSONSchema(packSchema, { io: "input" }), null, 2)}\n`);
  });
});
