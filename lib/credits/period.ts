import { FREE_PERIOD_DAYS, TRIAL_DAYS } from "@/lib/billing/plans";

const DAY_MS = 86_400_000;

export type Period = { start: Date; end: Date };

export function trialPeriod(startedAt: Date): Period {
  return { start: startedAt, end: new Date(startedAt.getTime() + TRIAL_DAYS * DAY_MS) };
}

export function freePeriod(from: Date): Period {
  return { start: from, end: new Date(from.getTime() + FREE_PERIOD_DAYS * DAY_MS) };
}

/** The UTC calendar day of an instant, as YYYY-MM-DD. Daily caps and the global guard use it. */
export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function utcDayStart(now: Date): Date {
  return new Date(`${utcDay(now)}T00:00:00.000Z`);
}
