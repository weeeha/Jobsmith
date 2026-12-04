import { describe, expect, it } from "vitest";
import {
  addDays,
  calendarEvents,
  calendarHref,
  dayName,
  eventName,
  eventShort,
  eventsByDate,
  isCalendarDate,
  monthDays,
  parseCalendarQuery,
  rangeTitle,
  shiftAnchor,
  weekDays,
  type CalendarNextAction,
  type CalendarStage,
} from "@/lib/jobs/calendar";

const TZ = "America/Toronto";

function stage(overrides: Partial<CalendarStage>): CalendarStage {
  return {
    id: "s",
    label: "Hiring manager",
    status: "scheduled",
    scheduledAt: new Date("2026-11-26T20:00:00.000Z"),
    jobStatus: "active",
    slug: "design-lead-northwind-labs",
    role: "Design Lead",
    company: "Northwind Labs",
    ...overrides,
  };
}

function next(overrides: Partial<CalendarNextAction>): CalendarNextAction {
  return {
    id: "j",
    slug: "staff-product-designer-acme-robotics",
    role: "Staff Product Designer",
    company: "Acme Robotics",
    nextAction: "Follow up with the recruiter",
    nextActionAt: new Date("2026-11-25T14:00:00.000Z"),
    ...overrides,
  };
}

describe("calendarEvents", () => {
  it("puts a call on the profile zone's day and hour", () => {
    // 01:30 UTC on 27 Nov is still 26 Nov, 20:30 in Toronto.
    const [event] = calendarEvents([stage({ scheduledAt: new Date("2026-11-27T01:30:00.000Z") })], [], "active", TZ);
    expect(event).toMatchObject({ kind: "call", date: "2026-11-26", time: "20:30", what: "Hiring manager", job: "Design Lead at Northwind Labs" });
  });

  it("follows daylight saving: the same UTC hour is a different local hour in summer", () => {
    const [summer] = calendarEvents([stage({ scheduledAt: new Date("2026-07-15T15:00:00.000Z") })], [], "active", TZ);
    const [winter] = calendarEvents([stage({ scheduledAt: new Date("2026-12-15T15:00:00.000Z") })], [], "active", TZ);
    expect(summer!.time).toBe("11:00");
    expect(winter!.time).toBe("10:00");
  });

  it("shows done calls and next actions with no hour, and skips skipped or untimed stages", () => {
    const events = calendarEvents(
      [stage({ id: "done", status: "done", scheduledAt: new Date("2026-11-17T15:00:00.000Z") }), stage({ id: "skip", status: "skipped" }), stage({ id: "up", status: "upcoming" })],
      [next({}), next({ id: "none", nextActionAt: null })],
      "active",
      TZ,
    );
    expect(events.map((e) => [e.id, e.kind, e.date, e.time])).toEqual([
      ["stage-done", "done", "2026-11-17", "10:00"],
      ["next-j", "next", "2026-11-25", null],
    ]);
  });

  it("names a next action without text as a next action, not as nothing", () => {
    const [event] = calendarEvents([], [next({ nextAction: "  " })], "active", TZ);
    expect(event!.what).toBe("Next action");
  });

  it("shows a closed job's past calls only in the Closed set, and never its leftovers", () => {
    const stages = [
      stage({ id: "past", status: "done", jobStatus: "closed" }),
      stage({ id: "left", status: "scheduled", jobStatus: "closed" }),
      stage({ id: "live", status: "scheduled", jobStatus: "active" }),
    ];
    expect(calendarEvents(stages, [next({})], "closed", TZ).map((e) => e.id)).toEqual(["stage-past"]);
    expect(calendarEvents(stages, [next({})], "active", TZ).map((e) => e.id)).toEqual(["next-j", "stage-live"]);
  });

  it("orders a day by time, then the untimed next actions", () => {
    const events = calendarEvents(
      [stage({ id: "late", scheduledAt: new Date("2026-11-25T21:00:00.000Z") }), stage({ id: "early", scheduledAt: new Date("2026-11-25T14:00:00.000Z") })],
      [next({})],
      "active",
      TZ,
    );
    expect(events.map((e) => e.id)).toEqual(["stage-early", "stage-late", "next-j"]);
    expect(eventsByDate(events).get("2026-11-25")).toHaveLength(3);
  });

  it("writes the chip text and the full accessible name", () => {
    const [call] = calendarEvents([stage({})], [], "active", TZ);
    expect(eventShort(call!)).toBe("15:00 Hiring manager");
    expect(eventName(call!)).toBe("Call, 15:00, Hiring manager, Design Lead at Northwind Labs");
    const [action] = calendarEvents([], [next({})], "active", TZ);
    expect(eventShort(action!)).toBe("Follow up with the recruiter");
    expect(eventName(action!)).toBe("Next action, Follow up with the recruiter, Staff Product Designer at Acme Robotics");
  });
});

describe("grids", () => {
  it("lays out November 2026 Monday first in six whole weeks", () => {
    const days = monthDays("2026-11-18", "2026-11-29");
    // 30 Nov 2026 is a Monday, so the month spills into a sixth week.
    expect(days).toHaveLength(42);
    expect(days[41]).toMatchObject({ date: "2026-12-06", inRange: false });
    // 1 Nov 2026 is a Sunday, so the grid opens on Monday 26 Oct.
    expect(days[0]).toMatchObject({ date: "2026-10-26", weekday: "Mon", inRange: false });
    expect(days[6]).toMatchObject({ date: "2026-11-01", weekday: "Sun", inRange: true });
    expect(days[34]).toMatchObject({ date: "2026-11-29", isToday: true });
    expect(days.filter((d) => d.inRange)).toHaveLength(30);
  });

  it("uses six weeks only when the month needs them", () => {
    // October 2026 starts on a Thursday and ends on a Saturday: five weeks.
    expect(monthDays("2026-10-10", "2026-10-10")).toHaveLength(35);
    // February 2027 starts on a Monday and has 28 days: exactly four weeks.
    expect(monthDays("2027-02-10", "2027-02-10")).toHaveLength(28);
  });

  it("gives the week Monday to Sunday", () => {
    expect(weekDays("2026-11-26", "2026-11-29").map((d) => d.date)).toEqual([
      "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29",
    ]);
  });

  it("steps a month or a week across year ends", () => {
    expect(shiftAnchor({ range: "month", anchor: "2026-12-31" }, 1)).toBe("2027-01-01");
    expect(shiftAnchor({ range: "month", anchor: "2026-01-31" }, -1)).toBe("2025-12-01");
    expect(shiftAnchor({ range: "week", anchor: "2026-12-30" }, 1)).toBe("2027-01-04");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
});

describe("query and words", () => {
  it("reads the range and date, falling back on anything it cannot read", () => {
    expect(parseCalendarQuery("week", "2026-11-23", "2026-11-29")).toEqual({ range: "week", anchor: "2026-11-23" });
    expect(parseCalendarQuery(undefined, "2026-02-30", "2026-11-29")).toEqual({ range: "month", anchor: "2026-11-29" });
    expect(parseCalendarQuery(["week"], ["2026-11-01"], "2026-11-29")).toEqual({ range: "month", anchor: "2026-11-29" });
    expect(isCalendarDate("2026-13-01")).toBe(false);
  });

  it("titles the range and names a day", () => {
    expect(rangeTitle({ range: "month", anchor: "2026-11-18" })).toBe("November 2026");
    expect(rangeTitle({ range: "week", anchor: "2026-11-26" })).toBe("Week of 23 Nov 2026");
    // 3 Dec 2026 is a Thursday.
    expect(dayName("2026-12-03")).toBe("Thu 3 December");
  });

  it("keeps Closed and the range in the address", () => {
    expect(calendarHref({ range: "week", anchor: "2026-11-23" }, "closed")).toBe("/board/calendar?view=closed&range=week&date=2026-11-23");
    expect(calendarHref({ range: "month", anchor: "2026-12-01" }, "active")).toBe("/board/calendar?date=2026-12-01");
  });
});
