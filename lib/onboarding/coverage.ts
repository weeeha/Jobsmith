export const COVERAGE_MIN = 0.85;
export const EXTRA_MAX = 0.1;

function wordSet(text: string): Set<string> {
  return new Set((text.toLowerCase().match(/\p{L}{4,}/gu) ?? []));
}

/**
 * Compares the code-extracted text with the model's cleaned text by distinct
 * words of four or more letters. A cleaned text that drops more than 15 percent
 * of the source's words, or adds more than 10 percent of its own, is not a
 * cleanup but a rewrite, and the extracted text is shown instead.
 */
export function coverageCheck(
  source: string,
  cleaned: string,
): { ok: boolean; coverage: number; extra: number } {
  const from = wordSet(source);
  if (from.size === 0) return { ok: false, coverage: 0, extra: 0 };
  const to = wordSet(cleaned);
  let kept = 0;
  for (const word of from) if (to.has(word)) kept++;
  let invented = 0;
  for (const word of to) if (!from.has(word)) invented++;
  const coverage = kept / from.size;
  const extra = to.size === 0 ? 0 : invented / to.size;
  return { ok: coverage >= COVERAGE_MIN && extra <= EXTRA_MAX, coverage, extra };
}
