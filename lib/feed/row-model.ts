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

// "Berlin · Hybrid", the facts under the role title. A location that already says the work mode
// ("Remote", "Remote, Europe") is not followed by the same word again.
export function rowFacts(item: Pick<FeedRow, "location" | "workMode">): string[] {
  const facts: string[] = [];
  if (item.location) facts.push(item.location);
  if (item.workMode) {
    const word = MODE_WORDS[item.workMode];
    const letters = (text: string) => text.toLowerCase().replace(/[^a-z]/g, "");
    if (!item.location || !letters(item.location).includes(letters(word))) facts.push(word);
  }
  return facts;
}

export function workModeWord(mode: FeedRow["workMode"]): string | null {
  return mode ? MODE_WORDS[mode] : null;
}

// "165,000 to 190,000 USD", or null when the posting states no pay. A fixed locale, so the server
// and the browser print the same text.
export function payText(item: Pick<FeedRow, "compMin" | "compMax" | "compCurrency">): string | null {
  const { compMin, compMax, compCurrency } = item;
  if (compMin === null && compMax === null) return null;
  const n = (value: number) => value.toLocaleString("en-US");
  const figures = compMin !== null && compMax !== null && compMin !== compMax ? `${n(compMin)} to ${n(compMax)}` : n((compMin ?? compMax)!);
  return compCurrency ? `${figures} ${compCurrency}` : figures;
}

export type CardChipTone = "approved" | "pending" | "action" | "neutral" | "outline";
export type CardChip = { key: string; text: string; tone: CardChipTone; band?: "good" | "mixed" | "weak" };

const BAND_TONES = { good: "approved", mixed: "pending", weak: "neutral" } as const;

// The chips on a Feed card, in order: the score with its band (or Scoring, or Not scored), the
// filters it misses, On your board, Changed, Also on N sources, and a preset's attribution. "New"
// is not a chip: it sits beside the title. Tone always comes with words, never color alone.
export function cardChips(
  item: Pick<FeedRow, "fitScore" | "fitStatus" | "band" | "bandWords" | "misses" | "state" | "changed" | "alsoOn" | "attribution">,
): CardChip[] {
  const chips: CardChip[] = [];
  if (item.fitScore !== null && item.band && item.bandWords) {
    chips.push({ key: "fit", text: `${item.fitScore} ${item.bandWords}`, tone: BAND_TONES[item.band], band: item.band });
  } else if (item.fitStatus === "pending") {
    chips.push({ key: "fit", text: "Scoring", tone: "outline" });
  } else {
    chips.push({ key: "fit", text: "Not scored", tone: "outline" });
  }
  if (item.misses.length > 0) chips.push({ key: "misses", text: missesLine(item.misses), tone: "action" });
  if (item.state === "saved") chips.push({ key: "board", text: "On your board", tone: "neutral" });
  if (item.changed) chips.push({ key: "changed", text: "Changed", tone: "neutral" });
  if (item.alsoOn > 0) chips.push({ key: "also", text: alsoOnLine(item.alsoOn), tone: "neutral" });
  if (item.attribution) chips.push({ key: "via", text: `via ${item.attribution}`, tone: "neutral" });
  return chips;
}

export type CardFactKind = "mode" | "place" | "pay" | "size" | "industry";
export type CardFact = { kind: CardFactKind; text: string };

// The fact chips on a Feed card and in the job panel, in order: work mode, place, pay (or "Pay not
// listed", so a missing figure reads as missing rather than hidden), company size and industry.
// A location that only repeats the work mode ("Remote" on a remote role) is not its own chip.
export function cardFacts(
  item: Pick<FeedRow, "location" | "workMode" | "compMin" | "compMax" | "compCurrency" | "companySize" | "companyIndustry">,
): CardFact[] {
  const facts: CardFact[] = [];
  const mode = workModeWord(item.workMode);
  const letters = (text: string) => text.toLowerCase().replace(/[^a-z]/g, "");
  if (mode) facts.push({ kind: "mode", text: mode });
  if (item.location && (!mode || letters(item.location) !== letters(mode))) facts.push({ kind: "place", text: item.location });
  facts.push({ kind: "pay", text: payText(item) ?? "Pay not listed" });
  if (item.companySize) facts.push({ kind: "size", text: item.companySize });
  if (item.companyIndustry) facts.push({ kind: "industry", text: item.companyIndustry });
  return facts;
}
