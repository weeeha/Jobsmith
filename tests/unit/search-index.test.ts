import { describe, expect, it } from "vitest";
import { buildSearchIndex, flatResults, searchResults, SEARCH_LIMITS, type SearchIndex, type SearchPage } from "@/lib/search";

const job = (slug: string, roleTitle: string, companyId: string, companyName: string, status = "active", stage = "Applied") => ({
  slug,
  roleTitle,
  companyId,
  companyName,
  status,
  stage: { label: stage },
});

const companies = [
  { id: "c1", name: "Acme Robotics" },
  { id: "c2", name: "Zürich Freight" },
  { id: "c3", name: "Northwind" },
];
const jobs = [
  job("old", "Designer", "c1", "Acme Robotics", "closed", "Offer"),
  job("staff", "Staff Product Designer", "c1", "Acme Robotics", "active", "Interview"),
  job("lead", "Design Lead", "c2", "Zürich Freight"),
  job("pm", "Product Manager", "c3", "Northwind", "active", "Saved"),
];
const pages: SearchPage[] = [
  { id: "board", label: "Board", href: "/board" },
  { id: "feed", label: "Feed", href: "/feed" },
];

const index: SearchIndex = buildSearchIndex(companies, jobs);
const titles = (rows: { title: string }[]) => rows.map((row) => row.title);

describe("buildSearchIndex", () => {
  it("lists active jobs before closed ones, and says Closed in place of a closed job's stage", () => {
    expect(index.jobs.map((j) => j.slug)).toEqual(["staff", "lead", "pm", "old"]);
    expect(index.jobs.find((j) => j.slug === "old")).toMatchObject({ stageLabel: "Closed", closed: true });
    expect(index.jobs.find((j) => j.slug === "staff")).toMatchObject({ stageLabel: "Interview", closed: false });
  });

  it("counts each company's jobs", () => {
    expect(index.companies).toEqual([
      { id: "c1", name: "Acme Robotics", jobCount: 2 },
      { id: "c2", name: "Zürich Freight", jobCount: 1 },
      { id: "c3", name: "Northwind", jobCount: 1 },
    ]);
  });
});

describe("searchResults", () => {
  it("with nothing typed lists the first jobs and companies and no pages", () => {
    const groups = searchResults(index, pages, "  ");
    expect(titles(groups.jobs)).toEqual(["Staff Product Designer", "Design Lead", "Product Manager", "Designer"]);
    expect(titles(groups.companies)).toEqual(["Acme Robotics", "Zürich Freight", "Northwind"]);
    expect(groups.pages).toEqual([]);
  });

  it("finds a job by its role or its company, and links each kind to its own place", () => {
    const groups = searchResults(index, pages, "acme");
    expect(titles(groups.jobs)).toEqual(["Staff Product Designer", "Designer"]);
    expect(groups.jobs[0]).toMatchObject({ kind: "job", detail: "Acme Robotics", note: "Interview", href: "/jobs/staff" });
    expect(groups.companies).toEqual([
      { key: "company-c1", kind: "company", title: "Acme Robotics", detail: null, note: "2 jobs", href: "/companies?company=c1" },
    ]);
  });

  it("needs every word of the query, in any order", () => {
    expect(titles(searchResults(index, pages, "designer staff").jobs)).toEqual(["Staff Product Designer"]);
    expect(flatResults(searchResults(index, pages, "designer plumber"))).toEqual([]);
  });

  it("ranks a title that starts with the query first, and a closed job after an open one that matches as well", () => {
    // "Design Lead" and "Designer" both start with it; the open one leads. "Staff Product Designer" has it as a later word.
    expect(titles(searchResults(index, pages, "design").jobs)).toEqual(["Design Lead", "Designer", "Staff Product Designer"]);
  });

  it("ignores case and accents", () => {
    expect(titles(searchResults(index, pages, "ZURICH").companies)).toEqual(["Zürich Freight"]);
    expect(searchResults(index, pages, "zürich").companies[0].note).toBe("1 job");
  });

  it("finds pages by name", () => {
    expect(searchResults(index, pages, "fee").pages).toEqual([{ key: "page-feed", kind: "page", title: "Feed", detail: null, note: null, href: "/feed" }]);
  });

  it("caps each group", () => {
    const many = buildSearchIndex(
      [{ id: "c", name: "Co" }],
      Array.from({ length: 20 }, (_, n) => job(`j${n}`, `Designer ${n}`, "c", "Co")),
    );
    expect(searchResults(many, pages, "designer").jobs).toHaveLength(SEARCH_LIMITS.jobs);
    expect(searchResults(many, pages, "").jobs).toHaveLength(SEARCH_LIMITS.jobs);
  });
});

describe("pages carried by the index", () => {
  it("the index's own pages are searched after the app's pages", () => {
    const extra: SearchPage[] = [{ id: "speak-words", label: "Words, Say it out loud", href: "/speak/words?from=%2Flibrary" }];
    const withSpeak = buildSearchIndex(companies, jobs, extra);
    const found = searchResults(withSpeak, pages, "words").pages;
    expect(found.map((r) => r.title)).toEqual(["Words, Say it out loud"]);
    expect(found[0].href).toBe("/speak/words?from=%2Flibrary");
    expect(buildSearchIndex(companies, jobs).pages).toEqual([]);
  });
});
