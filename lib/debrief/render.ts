import { z } from "zod";
import { hasDebriefHeading } from "./grammar";
import { ASKED_TEXT_MAX, ASK_OUTCOMES, MAX_FOLLOW_UPS_FORM, type AskOutcome, type NextKind } from "./values";

export type QuickForm = {
  rating: number | null;
  asked: { text: string; outcome: AskOutcome; why?: string | null; said?: string | null; spine?: string | null }[];
  followUps: { text: string; dueOn: string | null }[];
  next: { kind: NextKind; text: string } | null;
  anything: string | null;
};

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const optionalLine = z.string().nullish();

// The parser reads a trailing "(due X)" or "· YYYY-MM-DD" as a due date, so a
// follow-up with no date gets those tails changed to something it ignores.
function plainFollowUp(text: string): string {
  return oneLine(text)
    .replace(/\(due(?=\s)/gi, "$&:")
    .replace(/\u00B7(?=\s*\d{4}-\d{1,2}-\d{1,2}\s*$)/, "-");
}

// A backslash in front of a line stops the parser reading it as a heading,
// title, or Rating, Next or ask label; the line then stays in the notes.
const STRUCTURAL = /^(?:\s*#|\s*(?:[-*+]\s+)?\*\*(?:Went|Why|Said|Spine|Rating|Next):?\*\*)/i;
function escapeNotes(text: string): string {
  return text
    .split("\n")
    .map((line) => (STRUCTURAL.test(line) ? `\\${line}` : line))
    .join("\n");
}

export const quickFormSchema = z.object({
  rating: z.number().int().min(1).max(5).nullable(),
  asked: z
    .array(
      z.object({
        text: z.string().transform(oneLine).pipe(z.string().min(1).max(ASKED_TEXT_MAX)),
        outcome: z.enum(ASK_OUTCOMES),
        why: optionalLine,
        said: optionalLine,
        spine: optionalLine,
      }),
    )
    .default([]),
  followUps: z
    .array(
      z.object({
        text: z.string().transform(oneLine).pipe(z.string().min(1)),
        dueOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
      }),
    )
    .max(MAX_FOLLOW_UPS_FORM, "Six follow-ups at most.")
    .default([]),
  next: z.object({ kind: z.enum(["next_round", "waiting", "rejected", "withdrawn"]), text: z.string() }).nullable().default(null),
  anything: z.string().nullable().default(null),
});

// The list form (`- "text"` with indented labels) is used for questions
// because the heading form cuts the text at the first " (".
export function renderDebrief(form: QuickForm, input: { stageLabel: string; transcribed?: boolean }): string {
  const blocks: string[] = [];
  if (form.rating !== null) blocks.push(`**Rating:** ${form.rating}/5`);

  if (form.asked.length > 0) {
    const items = form.asked.map((a) => {
      // A double quote inside the text would end the quoted span early.
      const lines = [`- "${oneLine(a.text).replace(/"/g, "'")}"`];
      if (a.outcome !== "unclear") lines.push(`  - **Went:** ${a.outcome}`);
      const extra: [string, string | null | undefined][] = [["Why", a.why], ["Said", a.said], ["Spine", a.spine]];
      for (const [label, value] of extra) {
        const v = value ? oneLine(value) : "";
        if (v !== "") lines.push(`  - **${label}:** ${v}`);
      }
      return lines.join("\n");
    });
    blocks.push(`## Asked\n\n${items.join("\n")}`);
  }

  if (form.followUps.length > 0) {
    const items = form.followUps.map((f) => `- ${f.dueOn ? oneLine(f.text) : plainFollowUp(f.text)}${f.dueOn ? ` (due ${f.dueOn})` : ""}`);
    blocks.push(`## Follow-ups\n\n${items.join("\n")}`);
  }

  if (form.next) {
    const label = form.next.kind.replace("_", " ");
    const text = oneLine(form.next.text);
    // Text stays on the label line: on its own line a leading list marker or
    // bold label would end the block or be read as a rating.
    blocks.push(`## Next steps\n\n**Next:** ${label}${text ? ` ${text}` : ""}`);
  }

  const anything = (form.anything ?? "").trim();
  if (anything !== "") blocks.push(`## Anything else\n\n${escapeNotes(anything)}`);

  if (blocks.length === 0) return "";
  const title = `# Debrief: ${oneLine(input.stageLabel)}${input.transcribed ? " (transcribed)" : ""}`;
  return `${title}\n\n${blocks.join("\n\n")}\n`;
}

export function composeBody(input: { formMd: string | null; text: string | null }): string {
  const form = (input.formMd ?? "").trim();
  const text = (input.text ?? "").trim();
  // Pasted text that already uses the grammar stays as written; anything
  // else is kept whole under a Transcript heading so it is not read as notes.
  const wrapped = text === "" ? "" : hasDebriefHeading(text) ? text : `## Transcript\n\n${text}`;
  return [form, wrapped].filter((s) => s !== "").join("\n\n");
}
