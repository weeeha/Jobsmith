/**
 * A job's pay range as one short line ("165,000–200,000 USD", "90,000 EUR"),
 * or null when neither end is known. The job page's meta chips and the
 * Overview tab's Pay section both read it.
 */
export function formatPayRange(min: number | null, max: number | null, currency: string | null): string | null {
  if (min === null && max === null) {
    return null;
  }
  if (min !== null && max !== null) {
    return `${min.toLocaleString()}–${max.toLocaleString()} ${currency ?? ""}`.trim();
  }
  const value = (min ?? max)!;
  return `${value.toLocaleString()} ${currency ?? ""}`.trim();
}
