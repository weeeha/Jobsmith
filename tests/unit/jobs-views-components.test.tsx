// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render as rtlRender, screen, within } from "@testing-library/react";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("@/app/(app)/board/actions", () => ({ moveAction: vi.fn(), closeAction: vi.fn(), reopenAction: vi.fn() }));

import { JobsHeader } from "@/components/jobs/jobs-header";
import { ActiveJobsTable, ClosedJobsTable } from "@/components/jobs/jobs-table";
import { LiveAnnouncerProvider } from "@/components/live-announcer";

// The table's row actions announce what they did, as in the app's layout.
const render = (ui: React.ReactElement) => rtlRender(<LiveAnnouncerProvider>{ui}</LiveAnnouncerProvider>);
import { JobsCalendar } from "@/components/jobs/jobs-calendar";
import { calendarEvents, type CalendarStage } from "@/lib/jobs/calendar";
import type { ActiveRow, ClosedRow } from "@/lib/jobs/table";
import { STAGE_KIND_LIST } from "@/lib/pipeline/kinds";
import type { StageVocabulary } from "@/lib/packs/vocabulary";

const VOCABULARY: StageVocabulary = {
  packId: "test",
  packVersion: 1,
  stages: STAGE_KIND_LIST.map((kind) => ({ kind, label: kind, column: kind, hidden: false })),
};

function activeRow(overrides: Partial<ActiveRow>): ActiveRow {
  return {
    id: "id",
    slug: "slug",
    role: "Product Designer",
    companyId: "c1",
    company: "Acme Robotics",
    logoUrl: null,
    stageLabel: "Saved",
    stageKind: "saved",
    stageOrder: 0,
    fit: null,
    daysInStage: null,
    nextAction: null,
    nextActionAt: null,
    location: null,
    pay: null,
    payValue: null,
    ...overrides,
  };
}

const ROWS: ActiveRow[] = [
  activeRow({ id: "a", slug: "design-lead", role: "Design Lead", company: "Northwind Labs", nextAction: "Send the portfolio link", nextActionAt: "2026-12-03T14:00:00.000Z", fit: { score: 82, band: "good", scoring: false, failed: [] }, daysInStage: 7 }),
  activeRow({ id: "b", slug: "ux-designer", role: "UX Designer", company: "Brightwater Games", location: "Montreal, Canada", pay: "90,000 to 110,000 CAD", payValue: 110000 }),
  activeRow({ id: "c", slug: "staff-designer", role: "Staff Product Designer", nextAction: "Follow up with the recruiter", nextActionAt: "2026-12-02T14:00:00.000Z", fit: { score: null, band: null, scoring: true, failed: [] } }),
];

function bodyRoles(): string[] {
  const [, body] = screen.getAllByRole("rowgroup");
  return within(body!).getAllByRole("rowheader").map((cell) => cell.textContent ?? "");
}

describe("JobsHeader", () => {
  it("names the page Jobs and marks the current view", () => {
    render(<JobsHeader view="table" set="active" hint="Select a column name to sort." action={<button type="button">Add job</button>} />);
    expect(screen.getByRole("heading", { level: 1, name: "Jobs" })).toBeTruthy();
    const views = screen.getByRole("navigation", { name: "Views" });
    const links = within(views).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["Board", "Table", "Calendar"]);
    expect(links.map((l) => l.getAttribute("aria-current"))).toEqual([null, "page", null]);
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/board", "/board/table", "/board/calendar"]);
  });

  it("keeps Closed when moving to another view", () => {
    render(<JobsHeader view="board" set="closed" hint="" action={null} />);
    const links = within(screen.getByRole("navigation", { name: "Views" })).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/board?view=closed", "/board/table?view=closed", "/board/calendar?view=closed"]);
  });

  it("switches to Closed on the view it is on", () => {
    push.mockClear();
    render(<JobsHeader view="calendar" set="active" hint="" action={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Closed" }));
    expect(push).toHaveBeenCalledWith("/board/calendar?view=closed");
  });
});

describe("ActiveJobsTable", () => {
  it("opens sorted by the soonest next action, jobs without one last", () => {
    render(<ActiveJobsTable rows={ROWS} vocabulary={VOCABULARY} />);
    expect(bodyRoles()).toEqual(["Staff Product Designer", "Design Lead", "UX Designer"]);
    expect(screen.getByRole("columnheader", { name: /Next action/ }).getAttribute("aria-sort")).toBe("ascending");
    expect(screen.getByText("3 active jobs. Sorted by next action.")).toBeTruthy();
  });

  it("sorts by a column on select and reverses on the second select", () => {
    render(<ActiveJobsTable rows={ROWS} vocabulary={VOCABULARY} />);
    fireEvent.click(screen.getByRole("button", { name: /^Role/ }));
    expect(bodyRoles()).toEqual(["Design Lead", "Staff Product Designer", "UX Designer"]);
    expect(screen.getByRole("columnheader", { name: /Role/ }).getAttribute("aria-sort")).toBe("ascending");
    expect(screen.getByRole("columnheader", { name: /Next action/ }).getAttribute("aria-sort")).toBe("none");
    fireEvent.click(screen.getByRole("button", { name: /^Role/ }));
    expect(bodyRoles()).toEqual(["UX Designer", "Staff Product Designer", "Design Lead"]);
    expect(screen.getByRole("columnheader", { name: /Role/ }).getAttribute("aria-sort")).toBe("descending");
  });

  it("links each role to its job and says plainly what a job does not state", () => {
    render(<ActiveJobsTable rows={ROWS} vocabulary={VOCABULARY} />);
    expect(screen.getByRole("link", { name: "Design Lead at Northwind Labs" }).getAttribute("href")).toBe("/jobs/design-lead");
    const ux = screen.getByRole("rowheader", { name: "UX Designer at Brightwater Games" }).closest("tr")!;
    expect(within(ux).getByText("None set")).toBeTruthy();
    expect(within(ux).getByText("Not scored")).toBeTruthy();
    expect(within(ux).getByText("90,000 to 110,000 CAD")).toBeTruthy();
    const lead = screen.getByRole("rowheader", { name: "Design Lead at Northwind Labs" }).closest("tr")!;
    expect(within(lead).getByText("82 Good fit")).toBeTruthy();
    expect(within(lead).getByText("7 days")).toBeTruthy();
    expect(within(lead).getAllByText("Not listed")).toHaveLength(2);
    const staff = screen.getByRole("rowheader", { name: "Staff Product Designer at Acme Robotics" }).closest("tr")!;
    expect(within(staff).getByText("Scoring")).toBeTruthy();
  });

  it("opens a row's job from a click on a plain cell, but not from its links", () => {
    push.mockClear();
    render(<ActiveJobsTable rows={ROWS} vocabulary={VOCABULARY} />);
    const lead = screen.getByRole("rowheader", { name: "Design Lead at Northwind Labs" }).closest("tr")!;
    fireEvent.click(within(lead).getByText("Send the portfolio link"));
    expect(push).toHaveBeenCalledWith("/jobs/design-lead");
    push.mockClear();
    fireEvent.click(within(lead).getByRole("link", { name: "Northwind Labs" }));
    expect(push).not.toHaveBeenCalled();
  });

  it("ends each row with its actions in a last, unlabelled column", () => {
    render(<ActiveJobsTable rows={ROWS} vocabulary={VOCABULARY} />);
    expect(screen.getAllByRole("columnheader").at(-1)!.textContent).toBe("Actions");
    const lead = screen.getByRole("rowheader", { name: "Design Lead at Northwind Labs" }).closest("tr")!;
    const cells = lead.querySelectorAll("td");
    const actions = within(cells[cells.length - 1] as HTMLElement).getByRole("group", { name: "Actions for Design Lead at Northwind Labs" });
    expect(within(actions).getByRole("button", { name: /Move Design Lead at Northwind Labs/ })).toBeTruthy();
  });

  it("shows an empty state with no jobs", () => {
    render(<ActiveJobsTable rows={[]} vocabulary={VOCABULARY} />);
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("No active jobs.")).toBeTruthy();
  });
});

describe("ClosedJobsTable", () => {
  it("lists the reason and the stage the job closed at, newest first", () => {
    const rows: ClosedRow[] = [
      { id: "o", slug: "old", role: "Principal Designer", companyId: "c1", company: "Lumen Health", logoUrl: null, closedStage: "Panel", reason: "rejected", closedAt: "2026-10-01T00:00:00.000Z" },
      { id: "n", slug: "new", role: "Design Lead", companyId: "c1", company: "Orbit Analytics", logoUrl: null, closedStage: null, reason: "withdrawn", closedAt: "2026-11-20T00:00:00.000Z" },
    ];
    render(<ClosedJobsTable rows={rows} />);
    expect(bodyRoles()).toEqual(["Design Lead", "Principal Designer"]);
    const lead = screen.getByRole("rowheader", { name: "Design Lead at Orbit Analytics" }).closest("tr")!;
    expect(within(lead).getByText("Not recorded")).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: /Closed on/ }).getAttribute("aria-sort")).toBe("descending");
  });
});

const TZ = "America/Toronto";
function stage(overrides: Partial<CalendarStage>): CalendarStage {
  return {
    id: "s",
    label: "Hiring manager",
    status: "scheduled",
    scheduledAt: new Date("2026-11-26T20:00:00.000Z"),
    jobStatus: "active",
    slug: "design-lead",
    role: "Design Lead",
    company: "Northwind Labs",
    ...overrides,
  };
}
const EVENTS = calendarEvents(
  [stage({}), stage({ id: "d", status: "done", label: "Recruiter screen", scheduledAt: new Date("2026-11-17T15:00:00.000Z") })],
  [{ id: "j", slug: "staff-designer", role: "Staff Product Designer", company: "Acme Robotics", nextAction: "Follow up with the recruiter", nextActionAt: new Date("2026-11-25T14:00:00.000Z") }],
  "active",
  TZ,
);

describe("JobsCalendar", () => {
  it("draws the month Monday first with today marked and each item linked to its job", () => {
    render(<JobsCalendar query={{ range: "month", anchor: "2026-11-15" }} events={EVENTS} set="active" today="2026-11-29" />);
    expect(screen.getByRole("heading", { level: 2, name: "November 2026" })).toBeTruthy();
    const grid = screen.getAllByRole("list").find((l) => l.tagName === "OL")!;
    const cells = within(grid).getAllByRole("listitem").filter((li) => li.parentElement === grid);
    expect(cells).toHaveLength(42);
    expect(cells[0]!.getAttribute("aria-label")).toBe("Mon 26 October");
    expect(cells.find((c) => c.getAttribute("aria-label")?.startsWith("Sun 29 November"))!.getAttribute("aria-label")).toBe("Sun 29 November, today");
    expect(cells.find((c) => c.getAttribute("aria-label")?.startsWith("Thu 26 November"))!.getAttribute("aria-label")).toBe("Thu 26 November, 1 item");
    const call = screen.getAllByRole("link", { name: "Call, 15:00, Hiring manager, Design Lead at Northwind Labs" });
    // One chip in the grid and one card in the phone list under it.
    expect(call).toHaveLength(2);
    expect(call[0]!.getAttribute("href")).toBe("/jobs/design-lead");
    expect(screen.getAllByRole("link", { name: "Done, 10:00, Recruiter screen, Design Lead at Northwind Labs" })).toHaveLength(2);
    expect(screen.getByRole("heading", { level: 3, name: "Wed 25 November" })).toBeTruthy();
  });

  it("steps by month, keeps Closed in every link and offers Today away from it", () => {
    render(<JobsCalendar query={{ range: "month", anchor: "2026-10-15" }} events={[]} set="closed" today="2026-11-29" />);
    expect(screen.getByRole("link", { name: "Previous month" }).getAttribute("href")).toBe("/board/calendar?view=closed&date=2026-09-01");
    expect(screen.getByRole("link", { name: "Next month" }).getAttribute("href")).toBe("/board/calendar?view=closed&date=2026-11-01");
    expect(screen.getByRole("link", { name: "Today" }).getAttribute("href")).toBe("/board/calendar?view=closed&date=2026-11-29");
    const range = within(screen.getByRole("navigation", { name: "Range" })).getAllByRole("link");
    expect(range.map((l) => [l.textContent, l.getAttribute("aria-current")])).toEqual([["Month", "page"], ["Week", null]]);
    expect(screen.getByText("Nothing in October.")).toBeTruthy();
  });

  it("shows a week Monday to Sunday, with Nothing on empty days and no Today link when today is in it", () => {
    render(<JobsCalendar query={{ range: "week", anchor: "2026-11-26" }} events={EVENTS} set="active" today="2026-11-29" />);
    expect(screen.getByRole("heading", { level: 2, name: "Week of 23 Nov 2026" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Today" })).toBeNull();
    expect(screen.getByRole("link", { name: "Next week" }).getAttribute("href")).toBe("/board/calendar?range=week&date=2026-11-30");
    expect(screen.getAllByText("Nothing")).toHaveLength(5);
    expect(screen.getByRole("link", { name: "Next action, Follow up with the recruiter, Staff Product Designer at Acme Robotics" })).toBeTruthy();
  });
});
