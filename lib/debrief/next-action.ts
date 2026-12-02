import { addZonedDays, zonedAt, zonedDate } from "@/lib/time/zone";

export const NEXT_ACTION_MAX = 300;

const more = (n: number) => ` (+${n} more in the debrief)`;

// The job holds one next action, so the accepted follow-ups and the current
// action are folded into a single line. Pure: the profile zone and the clock
// come in as arguments.
export function composeNextAction(input: {
  followUps: { text: string; dueOn: string | null }[];
  current: { text: string; at: Date | null } | null;
  timeZone: string;
  now: Date;
}): { text: string; at: Date } {
  const { timeZone, now } = input;
  const tomorrow = zonedDate(addZonedDays(now, 1, timeZone), timeZone);
  const dated = input.followUps
    .map((f, index) => ({ text: f.text.trim(), day: f.dueOn ?? tomorrow, index }))
    .filter((f) => f.text !== "")
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.index - b.index));

  const items = dated.map((f) => f.text);
  const currentText = input.current?.text.trim() ?? "";
  if (currentText !== "" && !items.some((t) => t.toLowerCase() === currentText.toLowerCase())) items.push(currentText);

  const earliest = dated[0]?.day ?? tomorrow;
  const [year, month, day] = earliest.split("-").map(Number);
  let at = zonedAt(year, month, day, 9, 0, timeZone);
  if (input.current?.at && input.current.at.getTime() < at.getTime()) at = input.current.at;

  return { text: cut(items), at };
}

function cut(items: string[]): string {
  if (items.join("; ").length <= NEXT_ACTION_MAX) return items.join("; ");
  let kept = 0;
  for (let k = 1; k < items.length; k++) {
    if (items.slice(0, k).join("; ").length + more(items.length - k).length > NEXT_ACTION_MAX) break;
    kept = k;
  }
  // Whole items first; a first item longer than the limit is the one case
  // where it has to be cut mid-text.
  if (items.length === 1) return items[0].slice(0, NEXT_ACTION_MAX).trimEnd();
  if (kept === 0) {
    const room = NEXT_ACTION_MAX - more(items.length - 1).length;
    return `${items[0].slice(0, room).trimEnd()}${more(items.length - 1)}`;
  }
  return `${items.slice(0, kept).join("; ")}${more(items.length - kept)}`;
}
