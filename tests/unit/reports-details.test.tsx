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
    for (const label of ["Show as", "Sort by", "Group by", "Stages"]) expect(container.querySelector(`nav[aria-label="${label}"]`)).toBeNull();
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
    expect(texts(container, "h2")).toEqual(["10 applications, week by week"]);
    expect(container.querySelector('[data-slot="report-table"]')).toBeNull();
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
