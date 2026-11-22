const FENCE = /^```(?:markdown|md)?[ \t]*\n([\s\S]*?)\n```[ \t]*$/;

/**
 * Makes a generated document uniform: LF line endings, no trailing spaces, plain
 * ASCII quotes, dashes and ellipsis, ordinary spaces, and no code fence around
 * the whole text. Running it twice changes nothing.
 */
export function normalizeGenerated(text: string): string {
  let out = text.replace(/\r\n?/g, "\n").trim();
  const fenced = FENCE.exec(out);
  if (fenced) out = fenced[1];
  out = out
    .replace(/[“”„‟]/g, '"')
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[–—―−]/g, "-")
    .replace(/…/g, "...")
    .replace(/[   ]/g, " ")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n");
  return `${out.trim()}\n`;
}
