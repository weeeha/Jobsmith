import { speakItemKey, type SpeakKind } from "./keys";

export type ParsedSpeakItem = {
  kind: SpeakKind;
  group: string | null;
  position: number;
  text: string;
  detail: string | null;
  note: string | null;
  itemKey: string;
};
export type SpeakWarningCode = "unknown_heading" | "bad_word_line" | "bad_fix_line" | "empty_line_text" | "too_long";
export type SpeakWarning = { code: SpeakWarningCode; line: number; message: string };

/** The longest line a sheet item keeps, in characters. */
export const SPEAK_LINE_MAX = 500;

const SECTIONS: Record<string, SpeakKind> = { words: "word", phrases: "phrase", fixes: "fix" };
const FIX_ARROW = /\s*(?:->|→)\s*/;

/**
 * Reads a speaking sheet: `## Words`, `## Phrases` (with `###` groups) and
 * `## Fixes`, one `- ` line per item. Problems are warnings the owner can
 * read, never errors: every good line is kept.
 */
export function parseSpeakingSheet(md: string): { items: ParsedSpeakItem[]; warnings: SpeakWarning[] } {
  const items: ParsedSpeakItem[] = [];
  const warnings: SpeakWarning[] = [];
  // null before the first `##`; "skip" under a heading this format does not know.
  let section: SpeakKind | "skip" | null = null;
  let group: string | null = null;

  md.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1;
    const text = raw.trim();
    const h2 = /^##\s+(.+?)\s*#*$/.exec(text);
    if (h2 && !text.startsWith("###")) {
      const name = h2[1].trim();
      const kind = SECTIONS[name.toLowerCase()];
      section = kind ?? "skip";
      group = null;
      if (!kind) {
        warnings.push({ code: "unknown_heading", line, message: `Line ${line}: "${name}" is not Words, Phrases or Fixes, so its lines are skipped.` });
      }
      return;
    }
    const h3 = /^###\s+(.+?)\s*#*$/.exec(text);
    if (h3) {
      if (section === "phrase") group = h3[1].trim();
      return;
    }
    if (section === null || section === "skip") return;
    const bullet = /^[-*]\s*(.*)$/.exec(text);
    if (!bullet) return; // prose between items is the writer's own note
    const body = bullet[1].trim();
    if (body === "") {
      warnings.push({ code: "empty_line_text", line, message: `Line ${line}: the line has no text.` });
      return;
    }
    if (body.length > SPEAK_LINE_MAX) {
      warnings.push({ code: "too_long", line, message: `Line ${line}: keep a line under ${SPEAK_LINE_MAX} characters.` });
      return;
    }
    const position = items.length;
    if (section === "word") {
      const [word = "", respelling = "", ...rest] = body.split("|").map((part) => part.trim());
      if (word === "" || respelling === "") {
        warnings.push({ code: "bad_word_line", line, message: `Line ${line}: write a word as - word | RE-spell-ing | optional note.` });
        return;
      }
      const note = rest.join(" | ").trim();
      items.push({ kind: "word", group: null, position, text: word, detail: respelling, note: note === "" ? null : note, itemKey: speakItemKey("word", word) });
      return;
    }
    if (section === "fix") {
      const parts = body.split(FIX_ARROW);
      const said = parts[0]?.trim() ?? "";
      const clean = parts.slice(1).join(" ").trim();
      if (parts.length < 2 || said === "" || clean === "") {
        warnings.push({ code: "bad_fix_line", line, message: `Line ${line}: write a fix as - what was said -> the clean version.` });
        return;
      }
      items.push({ kind: "fix", group: null, position, text: clean, detail: said, note: null, itemKey: speakItemKey("fix", clean) });
      return;
    }
    items.push({ kind: "phrase", group, position, text: body, detail: null, note: null, itemKey: speakItemKey("phrase", body) });
  });

  return { items, warnings };
}
