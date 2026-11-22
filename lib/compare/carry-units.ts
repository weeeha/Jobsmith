// A stand-in for Milestone 21's `unitsForDiff` and `bodyFromUnits`
// (`lib/compare/units.ts`), which are not on this branch. It splits by line
// only; Milestone 21's version also splits long paragraph lines into
// sentences. When that module lands, the carry code switches to it and this
// file goes away.

// Stored bodies end without a newline, so one is added before the split:
// without it, a last line that gains lines after it would read as changed.
export function toUnits(body: string): string[] {
  const text = body.length === 0 ? "" : `${body}\n`;
  return text.length === 0 ? [] : text.split(/(?<=\n)/);
}

export function fromUnits(units: string[]): string {
  const joined = units.join("");
  return joined.endsWith("\n") ? joined.slice(0, -1) : joined;
}
