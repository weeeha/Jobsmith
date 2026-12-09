/**
 * Splits a saved posting (markdown, from the ATS's HTML through turndown, or typed) into the
 * sections the posting itself names, so the Feed panel can show "Responsibilities", "Benefits"
 * and the rest as their own blocks. Nothing is rewritten or invented: every section keeps the
 * posting's own heading and text. A posting with no headings comes back as one untitled section.
 */

export type PostingSectionKind = "about" | "work" | "requirements" | "niceToHave" | "benefits" | "pay" | "other";

export type PostingSection = {
  /** The posting's own heading, tidied; null for text before the first heading or a posting with none. */
  title: string | null;
  kind: PostingSectionKind;
  bodyMd: string;
};

const MAX_TITLE = 80;

// "## What you'll do"
const ATX_HEADING = /^#{1,6}\s+(.+?)\s*#*\s*$/;
// "**What you'll do**" or "**What you'll do:**" alone on its line, as many ATS editors write it.
const BOLD_LINE = /^(?:\*\*|__)([^*_]+?)(?:\*\*|__)\s*:?\s*$/;
// "Responsibilities:" alone on its line, starting a block (a plain-text posting).
const COLON_LINE = /^([A-Z][^.!?:*_#\-\n]{1,60}):\s*$/;

// Checked in order: "Nice to have" before "requirements" so "Nice to have skills" is not a requirement.
const KINDS: [PostingSectionKind, RegExp][] = [
  ["niceToHave", /nice to have|bonus|plus if|preferred|extra credit|would be great/],
  ["benefits", /benefit|perk|what we offer|we offer|why join|why you.?ll love|in return/],
  ["pay", /compensation|salary|pay range|pay\b|base pay/],
  ["requirements", /requirement|qualification|looking for|about you|who you are|you have|you bring|you.?ll need|must have|skills|experience|what we.?re looking/],
  ["work", /responsibilit|what you.?ll do|what you will do|you.?ll be working|you will be working|the role|about the role|your role|day to day|what you.?ll work on|in this role|the job|you will/],
  ["about", /about (us|the company|the team|[a-z0-9 &.]+$)|who we are|our mission|the team|company/],
];

export function postingSectionKind(title: string): PostingSectionKind {
  const t = title.toLowerCase().replace(/[’`]/g, "'");
  for (const [kind, pattern] of KINDS) if (pattern.test(t)) return kind;
  return "other";
}

function tidyTitle(raw: string): string {
  return raw
    .replace(/(\*\*|__)/g, "")
    .replace(/^_|_$/g, "")
    .replace(/\s*:\s*$/, "")
    .trim();
}

function headingOf(line: string, previousBlank: boolean): string | null {
  const trimmed = line.trim();
  const atx = ATX_HEADING.exec(trimmed);
  if (atx) return atx[1]!;
  if (!previousBlank) return null;
  const bold = BOLD_LINE.exec(trimmed);
  if (bold) return bold[1]!;
  const colon = COLON_LINE.exec(trimmed);
  if (colon) return colon[1]!;
  return null;
}

/** Turns plain-text bullets ("• item") into markdown list items so they render as a list. */
export function normalizePostingMarkdown(md: string): string {
  return md.replace(/\r\n?/g, "\n").replace(/^(\s*)[•·▪●◦]\s*/gm, "$1- ");
}

export function splitPostingSections(md: string): PostingSection[] {
  const source = normalizePostingMarkdown(md).trim();
  if (source === "") return [];

  const sections: { title: string | null; lines: string[] }[] = [{ title: null, lines: [] }];
  let inFence = false;
  let previousBlank = true;
  for (const line of source.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    const title = inFence ? null : headingOf(line, previousBlank);
    if (title !== null && tidyTitle(title).length > 0 && tidyTitle(title).length <= MAX_TITLE) {
      sections.push({ title: tidyTitle(title), lines: [] });
    } else {
      sections.at(-1)!.lines.push(line);
    }
    previousBlank = line.trim() === "";
  }

  return sections
    .map(({ title, lines }) => ({ title, kind: title ? postingSectionKind(title) : ("other" as const), bodyMd: lines.join("\n").trim() }))
    .filter((section) => section.bodyMd !== "");
}
