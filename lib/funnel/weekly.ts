import { MONTH_NAMES } from "./format";
import type { JobFacts } from "./types";

export const MAX_WEEKLY_BARS = 26;
export const PHONE_WEEKS = 12;

export type Bar = { key: string; label: string; count: number; share: number };
/** `cropped` is true when buckets older than the last 26 were left out, so the bars do not sum to every application. */
export type WeeklyBars = { unit: "week" | "month"; bars: Bar[]; cropped?: boolean };

const DAY_MS = 86_400_000;
const formatters = new Map<string, Intl.DateTimeFormat>();

type LocalDate = { year: number; month: number; day: number };

/** The calendar day in the zone, read from the zone's own wall clock. */
function localDate(at: Date, timeZone: string): LocalDate {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    formatters.set(timeZone, formatter);
  }
  const parts: Record<string, number> = {};
  for (const part of formatter.formatToParts(at)) if (part.type !== "literal") parts[part.type] = Number(part.value);
  return { year: parts.year, month: parts.month, day: parts.day };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The Monday of the ISO week that holds the local date, as a UTC-midnight timestamp, plus the ISO year and week. */
function isoWeekOf(d: LocalDate): { monday: number; year: number; week: number } {
  const date = Date.UTC(d.year, d.month - 1, d.day);
  const dayIndex = (new Date(date).getUTCDay() + 6) % 7; // Monday 0
  const monday = date - dayIndex * DAY_MS;
  const thursday = new Date(monday + 3 * DAY_MS);
  const year = thursday.getUTCFullYear();
  const week = Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / DAY_MS / 7) + 1;
  return { monday, year, week };
}

/** "2026-W36": the ISO week of the calendar day in the zone, so a time zone change inside a week cannot move a day. */
export function isoWeekKey(at: Date, timeZone: string): string {
  const { year, week } = isoWeekOf(localDate(at, timeZone));
  return `${year}-W${pad(week)}`;
}

/** "2026-09": the calendar month in the zone. */
export function monthKey(at: Date, timeZone: string): string {
  const { year, month } = localDate(at, timeZone);
  return `${year}-${pad(month)}`;
}

/** The day the job entered Applied, or null when it never did. */
export function appliedAt(f: JobFacts): Date | null {
  return f.stages.find((st) => st.kind === "applied")?.enteredAt ?? null;
}

function toBars(counts: { key: string; label: string; count: number }[]): Bar[] {
  const biggest = Math.max(0, ...counts.map((c) => c.count));
  return counts.map((c) => ({ ...c, share: biggest === 0 ? 0 : Math.round((c.count / biggest) * 100) }));
}

/**
 * Applications per week, or per month when the span runs past 26 weeks. Empty buckets between the first and last are kept.
 * A given `unit` is used as it is; weeks still keep only the last 26.
 */
export function weeklyBars(facts: JobFacts[], timeZone: string, unit?: "week" | "month"): WeeklyBars {
  const days: LocalDate[] = [];
  for (const f of facts) {
    const at = appliedAt(f);
    if (at) days.push(localDate(at, timeZone));
  }
  if (days.length === 0) return { unit: "week", bars: [] };

  const weeks = days.map(isoWeekOf);
  const firstMonday = Math.min(...weeks.map((w) => w.monday));
  const lastMonday = Math.max(...weeks.map((w) => w.monday));
  const spanWeeks = Math.round((lastMonday - firstMonday) / (7 * DAY_MS)) + 1;

  if (unit === "week" || (unit === undefined && spanWeeks <= MAX_WEEKLY_BARS)) {
    const byKey = new Map<string, number>();
    for (const w of weeks) {
      const key = `${w.year}-W${pad(w.week)}`;
      byKey.set(key, (byKey.get(key) ?? 0) + 1);
    }
    const buckets: { key: string; label: string; count: number }[] = [];
    for (let monday = firstMonday; monday <= lastMonday; monday += 7 * DAY_MS) {
      const d = new Date(monday);
      const { year, week } = isoWeekOf({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() });
      const key = `${year}-W${pad(week)}`;
      buckets.push({ key, label: `${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()]}`, count: byKey.get(key) ?? 0 });
    }
    return { unit: "week", bars: toBars(buckets.slice(-MAX_WEEKLY_BARS)), cropped: buckets.length > MAX_WEEKLY_BARS };
  }

  const byMonth = new Map<string, number>();
  for (const d of days) {
    const key = `${d.year}-${pad(d.month)}`;
    byMonth.set(key, (byMonth.get(key) ?? 0) + 1);
  }
  const first = days.reduce((a, b) => (a.year * 12 + a.month <= b.year * 12 + b.month ? a : b));
  const last = days.reduce((a, b) => (a.year * 12 + a.month >= b.year * 12 + b.month ? a : b));
  const buckets: { key: string; label: string; count: number }[] = [];
  let year = first.year;
  let month = first.month;
  while (year * 12 + month <= last.year * 12 + last.month) {
    const key = `${year}-${pad(month)}`;
    buckets.push({ key, label: `${MONTH_NAMES[month - 1]} ${year}`, count: byMonth.get(key) ?? 0 });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return { unit: "month", bars: toBars(buckets.slice(-MAX_WEEKLY_BARS)), cropped: buckets.length > MAX_WEEKLY_BARS };
}

/**
 * Applications in each of the last `weeks` ISO weeks, oldest first. The last
 * bar is the week that holds `now`, so an empty recent week shows as 0. Each
 * label is the week's Monday, such as "30 Nov".
 */
export function recentWeekBars(facts: JobFacts[], timeZone: string, now: Date, weeks: number): Bar[] {
  const current = isoWeekOf(localDate(now, timeZone)).monday;
  const counts = new Map<number, number>();
  for (const f of facts) {
    const at = appliedAt(f);
    if (!at) continue;
    const monday = isoWeekOf(localDate(at, timeZone)).monday;
    counts.set(monday, (counts.get(monday) ?? 0) + 1);
  }
  const buckets: { key: string; label: string; count: number }[] = [];
  for (let back = weeks - 1; back >= 0; back -= 1) {
    const monday = current - back * 7 * DAY_MS;
    const d = new Date(monday);
    const { year, week } = isoWeekOf({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() });
    buckets.push({ key: `${year}-W${pad(week)}`, label: `${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()]}`, count: counts.get(monday) ?? 0 });
  }
  return toBars(buckets);
}

/** The applied jobs whose application went out in the ISO week `key` ("2026-W49"), oldest first. */
export function appliedInWeek(facts: JobFacts[], timeZone: string, key: string): JobFacts[] {
  return facts
    .filter((f) => {
      const at = appliedAt(f);
      return at !== null && isoWeekKey(at, timeZone) === key;
    })
    .sort((a, b) => (appliedAt(a)?.getTime() ?? 0) - (appliedAt(b)?.getTime() ?? 0));
}

/** How many of the bars reached the goal. */
export function weeksAtGoal(bars: Bar[], goal: number): number {
  return bars.filter((bar) => bar.count >= goal).length;
}
