import { zonedDate, zonedParts } from "@/lib/time/zone";
import type { JobSet } from "./views";

// The Calendar view. Grids are built from calendar dates ("2026-11-23"), so
// they never depend on the server's own time zone; an instant (a call's time,
// a next action's date) becomes a calendar day only through the profile's
// time zone.

export type CalendarRange = "month" | "week";

/** A stage that had a time set: a call, scheduled or done. */
export type CalendarStage = {
  id: string;
  label: string;
  status: "upcoming" | "scheduled" | "done" | "skipped";
  scheduledAt: Date;
  jobStatus: JobSet;
  slug: string;
  role: string;
  company: string;
};

export type CalendarNextAction = {
  id: string;
  slug: string;
  role: string;
  company: string;
  nextAction: string | null;
  nextActionAt: Date | null;
};

export type EventKind = "call" | "next" | "done";

export type CalendarEvent = {
  id: string;
  kind: EventKind;
  /** The profile zone's calendar day, "YYYY-MM-DD". */
  date: string;
  /** "15:00" for a call; null for a next action, which has a day but no hour. */
  time: string | null;
  what: string;
  job: string;
  slug: string;
};

export const EVENT_WORDS: Record<EventKind, string> = {
  call: "Call",
  next: "Next action",
  done: "Done",
};

const KIND_ORDER: Record<EventKind, number> = { call: 0, next: 1, done: 2 };

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * What the calendar shows for one set of jobs. Active: scheduled calls, done
 * calls and next actions. Closed: only the calls that happened, since a
 * closed job's leftover scheduled call and next action will not happen.
 * A stage without a time (most pipeline moves) is never an event.
 */
export function calendarEvents(
  stages: readonly CalendarStage[],
  nextActions: readonly CalendarNextAction[],
  set: JobSet,
  timeZone: string,
): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  for (const stage of stages) {
    if (stage.jobStatus !== set) continue;
    const kind: EventKind | null =
      stage.status === "done" ? "done" : stage.status === "scheduled" && set === "active" ? "call" : null;
    if (!kind) continue;
    const { hour, minute } = zonedParts(stage.scheduledAt, timeZone);
    events.push({
      id: `stage-${stage.id}`,
      kind,
      date: zonedDate(stage.scheduledAt, timeZone),
      time: `${pad(hour)}:${pad(minute)}`,
      what: stage.label,
      job: `${stage.role} at ${stage.company}`,
      slug: stage.slug,
    });
  }
  if (set === "active") {
    for (const job of nextActions) {
      if (!job.nextActionAt) continue;
      events.push({
        id: `next-${job.id}`,
        kind: "next",
        date: zonedDate(job.nextActionAt, timeZone),
        time: null,
        what: job.nextAction?.trim() || "Next action",
        job: `${job.role} at ${job.company}`,
        slug: job.slug,
      });
    }
  }
  return events.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.time ?? "99:99").localeCompare(b.time ?? "99:99") ||
      KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
      a.job.localeCompare(b.job),
  );
}

export function eventsByDate(events: readonly CalendarEvent[]): Map<string, CalendarEvent[]> {
  const byDate = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    const list = byDate.get(event.date);
    if (list) list.push(event);
    else byDate.set(event.date, [event]);
  }
  return byDate;
}

/** The chip text: "15:00 Hiring manager", or the next action alone. */
export function eventShort(event: CalendarEvent): string {
  return event.time ? `${event.time} ${event.what}` : event.what;
}

/** The full name a screen reader hears and the tooltip shows. */
export function eventName(event: CalendarEvent): string {
  const when = event.time ? `, ${event.time}` : "";
  return `${EVENT_WORDS[event.kind]}${when}, ${event.what}, ${event.job}`;
}

// Calendar-date arithmetic in UTC, where every day is 24 hours long.

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

function toUtc(date: string): Date {
  const [, y, m, d] = DATE_RE.exec(date)!;
  return new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
}

function fromUtc(date: Date): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function isCalendarDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  return fromUtc(toUtc(value)) === value;
}

export function addDays(date: string, days: number): string {
  return fromUtc(new Date(toUtc(date).getTime() + days * DAY_MS));
}

/** 0 for Monday through 6 for Sunday. */
export function weekdayIndex(date: string): number {
  return (toUtc(date).getUTCDay() + 6) % 7;
}

export function startOfWeek(date: string): string {
  return addDays(date, -weekdayIndex(date));
}

function startOfMonth(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

function addMonths(date: string, months: number): string {
  const d = toUtc(startOfMonth(date));
  return fromUtc(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1)));
}

export type CalendarQuery = { range: CalendarRange; anchor: string };

/** `?range=week&date=2026-11-23`; anything unreadable falls back to this month around today. */
export function parseCalendarQuery(range: unknown, date: unknown, today: string): CalendarQuery {
  return {
    range: range === "week" ? "week" : "month",
    anchor: typeof date === "string" && isCalendarDate(date) ? date : today,
  };
}

export type CalendarDay = {
  date: string;
  day: number;
  weekday: (typeof WEEKDAYS)[number];
  inRange: boolean;
  isToday: boolean;
};

function dayOf(date: string, today: string, inRange: boolean): CalendarDay {
  return { date, day: Number(date.slice(8)), weekday: WEEKDAYS[weekdayIndex(date)]!, inRange, isToday: date === today };
}

/** The month that holds `anchor`, Monday first, in as many whole weeks as it needs (4 to 6). */
export function monthDays(anchor: string, today: string): CalendarDay[] {
  const first = startOfMonth(anchor);
  const month = first.slice(0, 7);
  const days: CalendarDay[] = [];
  for (let date = startOfWeek(first); ; date = addDays(date, 1)) {
    if (days.length % 7 === 0 && days.length > 0 && date.slice(0, 7) !== month) break;
    days.push(dayOf(date, today, date.slice(0, 7) === month));
  }
  return days;
}

/** Monday to Sunday of the week that holds `anchor`. */
export function weekDays(anchor: string, today: string): CalendarDay[] {
  const start = startOfWeek(anchor);
  return Array.from({ length: 7 }, (_, i) => dayOf(addDays(start, i), today, true));
}

/** The anchor one month or one week before (-1) or after (+1). */
export function shiftAnchor(query: CalendarQuery, step: -1 | 1): string {
  return query.range === "month" ? addMonths(query.anchor, step) : addDays(startOfWeek(query.anchor), 7 * step);
}

export function monthName(date: string): string {
  return MONTHS[Number(date.slice(5, 7)) - 1]!;
}

/** "November 2026", or "Week of 23 Nov 2026". */
export function rangeTitle(query: CalendarQuery): string {
  if (query.range === "month") return `${monthName(query.anchor)} ${query.anchor.slice(0, 4)}`;
  const start = startOfWeek(query.anchor);
  return `Week of ${Number(start.slice(8))} ${monthName(start).slice(0, 3)} ${start.slice(0, 4)}`;
}

/** "Mon 23 November", for a day's accessible name and the phone list. */
export function dayName(date: string): string {
  return `${WEEKDAYS[weekdayIndex(date)]} ${Number(date.slice(8))} ${monthName(date)}`;
}

export function calendarHref(query: CalendarQuery, set: JobSet): string {
  const params = new URLSearchParams();
  if (set === "closed") params.set("view", "closed");
  if (query.range === "week") params.set("range", "week");
  params.set("date", query.anchor);
  return `/board/calendar?${params.toString()}`;
}
