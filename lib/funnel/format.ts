export const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** "2026-09-01" as "1 Sep 2026". Fixed month names, so server and browser agree. */
export function formatIsoDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const month = MONTH_NAMES[Number(match[2]) - 1];
  if (!month) return iso;
  return `${Number(match[3])} ${month} ${match[1]}`;
}

/** "7 of 9" as is, and "83%" with its count beside it: "83% (10 of 12)". */
export function conversionText(c: { num: number; den: number; label: string }): string {
  return c.label.endsWith("%") ? `${c.label} (${c.num} of ${c.den})` : c.label;
}
