// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import {
  AddedDetail, CompaniesDetail, OutcomesDetail, ResponseDetail, StagesDetail, TimeDetail, type DetailProps,
} from "@/components/reports/details";
import { REPORT_IDS, type ReportId } from "@/lib/reports/ids";
import { buildFunnelFacts, fixtureTitles } from "../fixtures/funnel/facts";

const DETAILS: Record<ReportId, (props: DetailProps) => React.ReactNode> = {
  stages: StagesDetail,
  added: AddedDetail,
  response: ResponseDetail,
  time: TimeDetail,
  outcomes: OutcomesDetail,
  companies: CompaniesDetail,
};

function show(id: ReportId, params: DetailProps["params"] = {}, only?: number[], titles = fixtureTitles()) {
  const Detail = DETAILS[id];
  return render(<Detail data={buildFunnelFacts("all", only)} titles={titles} params={params} />).container;
}

const hrefs = (root: ParentNode, selector: string) => [...root.querySelectorAll(selector)].map((a) => a.getAttribute("href"));
const texts = (root: ParentNode, selector: string) => [...root.querySelectorAll(selector)].map((n) => n.textContent);
const current = (root: ParentNode, label: string) => texts(root, `nav[aria-label="${label}"] a[aria-current="true"]`);

describe("every report page", () => {
  it.each(REPORT_IDS)("%s has one h1 and a way back that keeps the window", (id) => {
    const container = show(id);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    expect(hrefs(container, "a")).toContain("/reports?window=all");
  });

  it.each(REPORT_IDS)("%s with no jobs says so and shows no controls of its own", (id) => {
    const container = show(id, {}, []);
    expect(container.textContent).toContain("No jobs in this window yet.");
    expect(container.textContent).not.toContain("0 of 0");
    for (const label of ["Show as", "Sort by", "Group by", "Stages", "Split by", "Weeks"]) expect(container.querySelector(`nav[aria-label="${label}"]`)).toBeNull();
  });

  it.each(REPORT_IDS)("%s with nothing applied never prints 0 of 0", (id) => {
    // J9 was dropped before applying and J10 is still saved.
    expect(show(id, {}, [9, 10]).textContent).not.toContain("0 of 0");
  });
});

describe("StagesDetail", () => {
  it("opens on Applied and lists the jobs behind its number", () => {
    const container = show("stages");
    expect(current(container, "Stages").join("")).toContain("Applied");
    expect(container.textContent).toContain("10 of 12 from Saved");
    expect(texts(container, "h2")).toContain("10 jobs reached Applied");
    const jobs = hrefs(container, '[data-slot="job-list"] a[href^="/jobs/"]');
    expect(jobs).toHaveLength(10);
    expect(jobs).toContain("/jobs/product-designer-1");
    expect(jobs).not.toContain("/jobs/product-designer-9");
  });

  it("split by source stacks each bar by source, explains each source in words and tags each job", () => {
    const container = show("stages", { split: "source" });
    expect(current(container, "Split by")).toEqual(["By source"]);
    expect(container.querySelectorAll('nav[aria-label="Stages"] [data-slot="bar-parts"]')).toHaveLength(8);
    expect(texts(container, '[data-slot="source-legend"] li')).toEqual([
      "Link3 of 3 applied reached a recruiter screen",
      "Pasted text0 of 3 applied reached a recruiter screen",
      "Added by hand3 of 4 applied reached a recruiter screen",
      "Feed2 jobs, none applied to yet",
    ]);
    const list = container.querySelector('[data-slot="job-list"]')!.textContent ?? "";
    expect(list).toContain("Pasted text");
    for (const href of hrefs(container, 'nav[aria-label="Stages"] a')) expect(href).toContain("split=source");
    expect(hrefs(container, 'nav[aria-label="Show as"] a').join(" ")).toContain("split=source");
  });

  it("without the split there are no stacked bars and no legend", () => {
    const container = show("stages");
    expect(current(container, "Split by")).toEqual(["No split"]);
    expect(container.querySelector('[data-slot="bar-parts"]')).toBeNull();
    expect(container.querySelector('[data-slot="source-legend"]')).toBeNull();
  });

  it("an unknown or repeated address value falls back instead of breaking the page", () => {
    const container = show("stages", { stage: ["nope", "saved"], view: "x" });
    expect(current(container, "Stages").join("")).toContain("Applied");
    expect(current(container, "Show as")).toEqual(["Chart"]);
    expect(container.querySelector('[data-slot="report-table"]')).toBeNull();
  });

  it("a repeated key reads its first value", () => {
    expect(texts(show("stages", { stage: ["saved", "offer"] }), "h2")).toContain("12 jobs reached Saved");
  });

  it("the table view keeps the pick, and every link keeps both", () => {
    const container = show("stages", { stage: "saved", view: "table" });
    const table = container.querySelector('table[aria-label="Jobs that reached each stage"]')!;
    expect(table).not.toBeNull();
    expect(texts(table, "thead th")).toEqual(["Stage", "Jobs", "From the stage before"]);
    expect(texts(container, "h2")).toContain("12 jobs reached Saved");
    expect(hrefs(table, "a")).toContain("/reports/stages?window=all&stage=offer&view=table");
    // Applied and Chart are the defaults, so they stay out of the address.
    expect(hrefs(table, "a")).toContain("/reports/stages?window=all&view=table");
    expect(hrefs(container, 'nav[aria-label="Show as"] a')).toEqual(["/reports/stages?window=all&stage=saved", "/reports/stages?window=all&stage=saved&view=table"]);
    expect(hrefs(container, "a")).toContain("/reports/stages?window=90d&stage=saved&view=table");
  });

  it("a job with no title row is left out of the list", () => {
    const titles = fixtureTitles().filter((title) => title.id !== "j1");
    const jobs = hrefs(show("stages", {}, undefined, titles), '[data-slot="job-list"] a[href^="/jobs/"]');
    expect(jobs).toHaveLength(9);
    expect(jobs).not.toContain("/jobs/product-designer-1");
  });

  it("a stage under one nobody reached shows no ratio", () => {
    const container = show("stages", {}, [9, 10]);
    expect(texts(container, "h2")).toContain("No job has reached Applied yet");
    expect(container.textContent).toContain("0 of 2 from Saved");
    expect(container.textContent).not.toContain("from Applied");
  });
});

describe("TimeDetail", () => {
  it("lists the jobs that stayed longest in the picked stage, the open ones marked", () => {
    const container = show("time");
    expect(texts(container, "h2")).toContain("Longest in Applied");
    const first = container.querySelector('[data-slot="job-list"] li')!;
    // J5 applied on 11 Sep and has not moved: 70 days on 20 Nov.
    expect(first.textContent).toContain("Product Designer 5");
    expect(first.textContent).toContain("Adatum Works, 70 days, still here");
  });

  it("an unknown stage falls back to Applied", () => {
    expect(texts(show("time", { stage: "nope" }), "h2")).toContain("Longest in Applied");
  });
});

describe("AddedDetail", () => {
  it("groups by month and shows the same numbers as a table", () => {
    const container = show("added", { by: "month", view: "table" });
    expect(texts(container, "h1")).toEqual(["Applications per month"]);
    expect(texts(container, "h2")).toEqual(["10 applications, month by month"]);
    const table = container.querySelector('table[aria-label="Applications per month"]')!;
    expect(texts(table, "thead th")).toEqual(["Month", "Applications"]);
    const counts = texts(table, "tbody td").map(Number);
    expect(counts.reduce((sum, n) => sum + n, 0)).toBe(10);
    expect(current(container, "Group by")).toEqual(["By month"]);
    expect(current(container, "Show as")).toEqual(["Table"]);
  });

  it("by week reads as a chart and a week with none stays in", () => {
    const container = show("added", { by: "week" });
    expect(texts(container, "h1")).toEqual(["Applications per week"]);
    expect(texts(container, "h2")).toEqual(["10 applications, week by week", "1 application sent in the week of 26 Oct"]);
    expect(container.querySelector('[data-slot="report-table"]')).toBeNull();
    expect(texts(container, 'nav[aria-label="Weeks"] a')).toHaveLength(9);
  });

  it("by week opens on the latest week, and picking a week lists the jobs sent in it", () => {
    expect(hrefs(show("added", { by: "week" }), '[data-slot="job-list"] a[href^="/jobs/"]')).toEqual(["/jobs/product-designer-6"]);
    const picked = show("added", { by: "week", week: "2026-W36" });
    expect(texts(picked, "h2")).toContain("3 applications sent in the week of 31 Aug");
    expect(hrefs(picked, '[data-slot="job-list"] a[href^="/jobs/"]').sort()).toEqual([1, 2, 3].map((n) => `/jobs/product-designer-${n}`));
    expect(texts(show("added", { by: "week", week: "2026-W38" }), "h2")).toContain("No applications went out in the week of 14 Sep");
    // An unknown week falls back to the latest one.
    expect(texts(show("added", { by: "week", week: "nope" }), "h2")).toContain("1 application sent in the week of 26 Oct");
  });

  it("every week link keeps the view, and the view switch keeps the week", () => {
    const container = show("added", { by: "week", week: "2026-W36", view: "table" });
    const weeks = hrefs(container, 'table a[href*="week="]');
    expect(weeks.length).toBeGreaterThan(0);
    for (const href of weeks) expect(href).toContain("view=table");
    expect(hrefs(container, 'nav[aria-label="Show as"] a').join(" ")).toContain("week=2026-W36");
  });

  it("with a goal each week says how it stood; without one nothing is said about it", () => {
    const data = { ...buildFunnelFacts("all"), weeklyGoal: 2 };
    const container = render(<AddedDetail data={data} titles={fixtureTitles()} params={{ by: "week" }} />).container;
    const notes = container.querySelector('nav[aria-label="Weeks"]')!.textContent ?? "";
    expect(notes.match(/Met the goal/g)).toHaveLength(3);
    expect(notes).toContain("1 short of the goal");
    expect(show("added", { by: "week" }).querySelector('nav[aria-label="Weeks"]')!.textContent).not.toContain("goal");
  });

  it("offers the goal control only when the page passes a way to save it", () => {
    const save = async () => undefined;
    const withAction = render(<AddedDetail data={buildFunnelFacts("all")} titles={fixtureTitles()} params={{ by: "week" }} goalAction={save} />).container;
    expect(texts(withAction, "button").join(" ")).toContain("Set goal");
    expect(texts(show("added", { by: "week" }), "button").join(" ")).not.toContain("Set goal");
  });

  it("nothing applied says so", () => {
    expect(texts(show("added", {}, [9, 10]), "h2")).toEqual(["No applications in this window"]);
  });
});

describe("ResponseDetail", () => {
  it("splits the applications and breaks the replies down by source and CV", () => {
    const container = show("response");
    expect(texts(container, "h2")).toEqual(["Replies to 10 applications", "By where the job came from", "By CV"]);
    expect(texts(container.querySelector('table[aria-label="Replies by CV"]')!, "thead th")).toEqual(["CV", "Applied", "Replied"]);
  });

  it("a source whose applications are all still waiting says so instead of a ratio", () => {
    // J6 applied on 1 Nov: 19 days in, still inside the 30 days.
    const container = show("response", {}, [6]);
    expect(texts(container, "h2")).toContain("Replies to 1 application");
    expect(container.textContent).not.toContain("0 of 0");
    expect(texts(container.querySelector('table[aria-label="Replies by CV"]')!, "tbody td")).toEqual(["1", "Still waiting"]);
  });

  it("nothing applied says so", () => {
    expect(texts(show("response", {}, [9, 10]), "h2")).toContain("No applications in this window");
  });
});

describe("OutcomesDetail", () => {
  it("counts the closes by stage and reason and lists the closed jobs, latest first", () => {
    const container = show("outcomes");
    // J12 was reopened, so six of the seven closes still stand.
    expect(texts(container, "h2")).toEqual(["By stage and reason", "6 closed jobs"]);
    const applied = [...container.querySelectorAll('table[aria-label="Closed jobs by stage and reason"] tbody tr')].find(
      (row) => row.querySelector("th")!.textContent === "Applied",
    )!;
    expect(texts(applied, "td")).toEqual(["2", "1 rejected, 1 ghosted"]);
    const first = container.querySelector('[data-slot="job-list"] li')!;
    expect(first.textContent).toContain("Product Designer 4");
    expect(first.textContent).toContain("Adatum Works, closed at Applied");
  });

  it("no close yet says so", () => {
    expect(texts(show("outcomes", {}, [10]), "h2")).toEqual(["By stage and reason", "No job has closed yet"]);
  });
});

describe("CompaniesDetail", () => {
  const names = (root: ParentNode) => texts(root, '[data-slot="report-table"] tbody th');

  it("sorts by jobs unless the address says otherwise", () => {
    const container = show("companies");
    expect(texts(container, "h2")).toEqual(["6 companies"]);
    expect(names(container)[0]).toBe("Northwind Traders");
    expect(current(container, "Sort by")).toEqual(["Jobs"]);
    expect(hrefs(container, 'nav[aria-label="Sort by"] a')).toEqual([
      "/reports/companies?window=all",
      "/reports/companies?window=all&sort=furthest",
      "/reports/companies?window=all&sort=recent",
    ]);
  });

  it("sorts by last activity, shown as a day, and the window links keep the sort", () => {
    const container = show("companies", { sort: "recent" });
    // J12 at Cedar Hill was reopened on 6 Nov, the latest thing in the fixture.
    expect(names(container)[0]).toBe("Cedar Hill");
    expect(container.querySelector('[data-slot="report-table"] tbody tr')!.textContent).toContain("6 Nov 2026");
    expect(hrefs(container, "a")).toContain("/reports/companies?window=90d&sort=recent");
  });

  it("an unknown sort falls back to jobs", () => {
    expect(current(show("companies", { sort: "nope" }), "Sort by")).toEqual(["Jobs"]);
  });
});
