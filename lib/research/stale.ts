export const STALE_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

type Dated = { createdAt: Date; editedAt: Date | null };

// Whole days since the later of createdAt and editedAt, never below zero.
export function ageDays(meta: Dated, now: Date): number {
  const last = Math.max(meta.createdAt.getTime(), meta.editedAt?.getTime() ?? 0);
  return Math.max(0, Math.floor((now.getTime() - last) / DAY_MS));
}

export function isStale(meta: Dated, now: Date): boolean {
  return ageDays(meta, now) > STALE_DAYS;
}

export function ageText(days: number): string {
  return `${days} ${days === 1 ? "day" : "days"} old`;
}
