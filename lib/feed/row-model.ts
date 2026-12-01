import { alsoOnLine, missesLine } from "./messages";
import type { FeedRow } from "./list";

// The chips on a row, in order (spec 5.6): New, Changed, the fit band words, Also on N sources,
// Misses, and the attribution of a preset. Pure, so the order is one place.
export function rowChips(item: Pick<FeedRow, "isNew" | "changed" | "bandWords" | "alsoOn" | "misses" | "attribution">): string[] {
  const chips: string[] = [];
  if (item.isNew) chips.push("New");
  if (item.changed) chips.push("Changed");
  if (item.bandWords) chips.push(item.bandWords);
  if (item.alsoOn > 0) chips.push(alsoOnLine(item.alsoOn));
  if (item.misses.length > 0) chips.push(missesLine(item.misses));
  if (item.attribution) chips.push(`via ${item.attribution}`);
  return chips;
}

const MODE_WORDS = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" } as const;

// "Berlin · Hybrid", the facts under the role title.
export function rowFacts(item: Pick<FeedRow, "location" | "workMode">): string[] {
  const facts: string[] = [];
  if (item.location) facts.push(item.location);
  if (item.workMode) facts.push(MODE_WORDS[item.workMode]);
  return facts;
}
