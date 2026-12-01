export const MIN_MEDIAN_VALUES = 3;

/** Odd count: the middle value. Even count: the mean of the two middle values, rounded. Empty: null. */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

const DAY_MS = 86_400_000;

/** Whole days elapsed between two instants, never below 0. */
export function wholeDays(from: Date, to: Date): number {
  return Math.max(0, Math.floor((to.getTime() - from.getTime()) / DAY_MS));
}

export function daysText(days: number): string {
  return `${days} ${days === 1 ? "day" : "days"}`;
}

/** The median of the values as text, or "Too few to tell" under MIN_MEDIAN_VALUES values. */
export function medianOrFew(values: number[]): { median: number | null; text: string } {
  if (values.length < MIN_MEDIAN_VALUES) return { median: null, text: "Too few to tell" };
  const m = median(values)!;
  return { median: m, text: daysText(m) };
}
