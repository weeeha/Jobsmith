import { keyFromTitle } from "@/lib/artifacts/normalize";
import { normalizeQuestion, questionKey } from "@/lib/prep/question-key";
import { zonedParts } from "@/lib/time/zone";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Same normalization and hash as Prep, so an asked question and a bank
// question that read alike share one key.
export function questionKeyOf(text: string): string {
  return questionKey(text);
}

// Quote and fuzzy-match comparisons run on this form.
export function normalizeTarget(text: string): string {
  return normalizeQuestion(text);
}

// One debrief document per stage; two stages with the same label must not
// collide, so the later one takes a numeric suffix.
export function debriefKeyFor(
  stage: { id: string; label: string },
  docs: { key: string; stageId: string | null }[],
): string {
  const base = `debrief-${keyFromTitle(stage.label)}`;
  const takenByOther = (key: string) => docs.some((d) => d.key === key && d.stageId !== stage.id);
  if (!takenByOther(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base}-${n}`;
    if (!takenByOther(candidate)) return candidate;
  }
}

// "3 Nov 2026" in the zone's calendar day, with fixed English month names so
// the text does not change with the server's locale.
export function formatDebriefDate(at: Date, timeZone: string): string {
  const { year, month, day } = zonedParts(at, timeZone);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}
