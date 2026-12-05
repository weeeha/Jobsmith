import { describe, expect, it } from "vitest";
import {
  ACTIVE_COLUMNS,
  CLOSED_COLUMNS,
  activeRow,
  closedRow,
  countLine,
  daysText,
  nextSort,
  sortRows,
  type ActiveRow,
} from "@/lib/jobs/table";
import { JOB_VIEW_PATHS, jobSetFrom, viewHref } from "@/lib/jobs/views";
import type { BoardCard } from "@/lib/db/scoped";

const NOW = new Date("2026-11-29T12:00:00.000Z");

function card(overrides: Partial<BoardCard> = {}): BoardCard {
  return {
    id: "id",
    slug: "slug",
    roleTitle: "Product Designer",
    companyId: "c1",
    companyName: "Acme Robotics",
    fitScore: null,
    fitStatus: "none",
    location: null,
    workMode: null,
    compMin: null,
    compMax: null,
    compCurrency: null,
    nextAction: null,
    nextActionAt: null,
    updatedAt: new Date("2026-11-01T00:00:00.000Z"),
    stage: { id: "stage", kind: "saved", label: "Saved", enteredAt: null },
    ...overrides,
  };
}

function row(overrides: Partial<ActiveRow>): ActiveRow {
  return { ...activeRow(card(), undefined, null, NOW), ...overrides };
}

describe("activeRow", () => {
  it("carries the Board query's facts as plain values", () => {
    const r = activeRow(
      card({
        stage: { id: "s", kind: "hiring_manager", label: "Hiring manager", enteredAt: new Date("2026-11-22T09:00:00.000Z") },
        nextAction: "Send the portfolio link",
        nextActionAt: new Date("2026-12-02T14:00:00.000Z"),
        compMin: 120000,
        compMax: 140000,
        compCurrency: "CAD",
        location: "Montreal, Canada",
      }),
      { score: 82, band: "good", scoring: false, failed: [] },
      "/api/assets/logo",
      NOW,
    );
    expect(r).toMatchObject({
      stageLabel: "Hiring manager",
      stageKind: "hiring_manager",
      stageOrder: 3,
      daysInStage: 7,
      nextActionAt: "2026-12-02T14:00:00.000Z",
      pay: "120,000 to 140,000 CAD",
      payValue: 140000,
      location: "Montreal, Canada",
      logoUrl: "/api/assets/logo",
    });
    expect(r.fit?.score).toBe(82);
  });

  it("leaves what the job does not state empty, never a made-up value", () => {
    const r = activeRow(card(), undefined, null, NOW);
    expect(r).toMatchObject({ fit: null, daysInStage: null, nextAction: null, nextActionAt: null, pay: null, payValue: null, location: null });
  });
});

describe("closedRow", () => {
  it("keeps the reason, the stage it closed at and the date", () => {
    const r = closedRow(
      {
        id: "c",
        slug: "c",
        roleTitle: "Design Lead",
        companyId: "c1",
        companyName: "Northwind Labs",
        closedReason: "withdrawn",
        closedAt: new Date("2026-11-20T10:00:00.000Z"),
        closedStageLabel: "Recruiter",
      },
      null,
    );
    expect(r).toEqual({
      id: "c",
      slug: "c",
      role: "Design Lead",
      companyId: "c1",
      company: "Northwind Labs",
      logoUrl: null,
      closedStage: "Recruiter",
      reason: "withdrawn",
      closedAt: "2026-11-20T10:00:00.000Z",
    });
  });
});

describe("sortRows", () => {
  const rows = [
    row({ id: "a", role: "Design Lead", nextActionAt: "2026-12-03T09:00:00.000Z", stageOrder: 3 }),
    row({ id: "b", role: "Staff Product Designer", nextActionAt: null, stageOrder: 1 }),
    row({ id: "c", role: "product designer", nextActionAt: "2026-11-30T09:00:00.000Z", stageOrder: 0 }),
  ];
  const ids = (list: ActiveRow[]) => list.map((r) => r.id);

  it("sorts the soonest next action first and keeps jobs without one last", () => {
    expect(ids(sortRows(rows, ACTIVE_COLUMNS, { key: "next", dir: "ascending" }))).toEqual(["c", "a", "b"]);
  });

  it("keeps empty values last when the column is reversed", () => {
    expect(ids(sortRows(rows, ACTIVE_COLUMNS, { key: "next", dir: "descending" }))).toEqual(["a", "c", "b"]);
  });

  it("sorts stages in pipeline order, not by name", () => {
    expect(ids(sortRows(rows, ACTIVE_COLUMNS, { key: "stage", dir: "ascending" }))).toEqual(["c", "b", "a"]);
  });

  it("sorts text without regard to case", () => {
    expect(ids(sortRows(rows, ACTIVE_COLUMNS, { key: "role", dir: "ascending" }))).toEqual(["a", "c", "b"]);
  });

  it("sorts pay by the number and fit by the score, blanks last", () => {
    const paid = [row({ id: "x", payValue: 95000 }), row({ id: "y", payValue: null }), row({ id: "z", payValue: 185000 })];
    expect(ids(sortRows(paid, ACTIVE_COLUMNS, { key: "pay", dir: "descending" }))).toEqual(["z", "x", "y"]);
    const fits = [
      row({ id: "x", fit: { score: 61, band: "mixed", scoring: false, failed: [] } }),
      row({ id: "y", fit: { score: null, band: null, scoring: true, failed: [] } }),
      row({ id: "z", fit: { score: 82, band: "good", scoring: false, failed: [] } }),
    ];
    expect(ids(sortRows(fits, ACTIVE_COLUMNS, { key: "fit", dir: "ascending" }))).toEqual(["x", "z", "y"]);
  });

  it("keeps the incoming order for ties", () => {
    const tied = [row({ id: "1", company: "Acme" }), row({ id: "2", company: "Acme" }), row({ id: "3", company: "Acme" })];
    expect(ids(sortRows(tied, ACTIVE_COLUMNS, { key: "company", dir: "descending" }))).toEqual(["1", "2", "3"]);
  });

  it("sorts closed rows newest first by default", () => {
    const closed = [
      { id: "old", slug: "o", role: "R", companyId: "c1", company: "C", logoUrl: null, closedStage: null, reason: "ghosted" as const, closedAt: "2026-10-01T00:00:00.000Z" },
      { id: "new", slug: "n", role: "R", companyId: "c1", company: "C", logoUrl: null, closedStage: null, reason: "rejected" as const, closedAt: "2026-11-01T00:00:00.000Z" },
    ];
    expect(sortRows(closed, CLOSED_COLUMNS, { key: "closedAt", dir: "descending" }).map((r) => r.id)).toEqual(["new", "old"]);
  });
});

describe("nextSort", () => {
  it("reverses the sorted column and starts another one ascending", () => {
    expect(nextSort({ key: "next", dir: "ascending" }, "next")).toEqual({ key: "next", dir: "descending" });
    expect(nextSort({ key: "next", dir: "descending" }, "next")).toEqual({ key: "next", dir: "ascending" });
    expect(nextSort({ key: "next", dir: "descending" }, "role")).toEqual({ key: "role", dir: "ascending" });
  });
});

describe("labels", () => {
  it("words days in stage the way the Board card does", () => {
    expect([daysText(null), daysText(0), daysText(1), daysText(9)]).toEqual(["", "Today", "1 day", "9 days"]);
  });

  it("says how many jobs and the sort", () => {
    expect(countLine(1, "active", "Next action")).toBe("1 active job. Sorted by next action.");
    expect(countLine(4, "closed", "Closed on")).toBe("4 closed jobs. Sorted by closed on.");
  });
});

describe("views", () => {
  it("keeps the Closed choice when moving between views", () => {
    expect(viewHref("/board/table", "closed")).toBe("/board/table?view=closed");
    expect(viewHref("/board", "active")).toBe("/board");
    expect(jobSetFrom("closed")).toBe("closed");
    expect(jobSetFrom(["closed"])).toBe("active");
    expect(jobSetFrom(undefined)).toBe("active");
  });

  it("lists every view's page for revalidation", () => {
    expect(JOB_VIEW_PATHS).toEqual(["/board", "/board/table", "/board/calendar"]);
  });
});
