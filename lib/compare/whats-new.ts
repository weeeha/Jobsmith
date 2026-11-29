export type WhatsNewLine = {
  rule: "new_section" | "removed_section" | "people" | "number" | "sources" | "changed_section";
  text: string;
};

export const WHATS_NEW_MAX_LINES = 12;
export const WHATS_NEW_MAX_NUMBERS = 4;
export const WHATS_NEW_OPEN_DAYS = 7;

const FENCE = /^\s{0,3}(```|~~~)/;
const HEADING_23 = /^(#{2,3})[ \t]+(.*?)[ \t]*$/;
const HEADING_ANY = /^#{1,6}[ \t]+(.*?)[ \t]*$/;
const BOLD_ITEM = /^\s*[-*]\s+\*\*([^*]+)\*\*/;
const PEOPLE_WORDS = ["people", "team", "leadership", "panel", "interviewers"];

/** Lowercase, markdown emphasis and punctuation removed, whitespace collapsed. */
export function normalizeHeading(text: string): string {
  return text
    .toLowerCase()
    .replace(/[*_`~]/g, "")
    .replace(/[\p{P}\p{S}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Heading text for display: closing hashes, emphasis marks and trailing punctuation removed. */
export function headingLabel(text: string): string {
  return text
    .replace(/[ \t]+#+[ \t]*$/, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .replace(/[.:!?;,]+$/, "")
    .trim();
}

function* bodyLines(body: string): Generator<{ line: string; index: number; inFence: boolean }> {
  let inFence = false;
  let index = 0;
  for (const raw of body.split("\n")) {
    const line = raw.replace(/\r$/, "");
    if (FENCE.test(line)) {
      inFence = !inFence;
    } else {
      yield { line, index, inFence };
    }
    index += raw.length + 1;
  }
}

export type SectionHeading = { key: string; label: string };

/** `##` and `###` headings outside fenced code, first occurrence per normalized text, in order. */
export function sectionHeadings(body: string): SectionHeading[] {
  const seen = new Set<string>();
  const out: SectionHeading[] = [];
  for (const { line, inFence } of bodyLines(body)) {
    if (inFence) continue;
    const m = HEADING_23.exec(line);
    if (!m) continue;
    const key = normalizeHeading(m[2]);
    const label = headingLabel(m[2]);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ key, label });
  }
  return out;
}

export function sectionChanges(previousBody: string, nextBody: string): { added: SectionHeading[]; removed: SectionHeading[] } {
  const before = sectionHeadings(previousBody);
  const after = sectionHeadings(nextBody);
  const beforeKeys = new Set(before.map((h) => h.key));
  const afterKeys = new Set(after.map((h) => h.key));
  return {
    added: after.filter((h) => !beforeKeys.has(h.key)),
    removed: before.filter((h) => !afterKeys.has(h.key)),
  };
}

/** Rules 1 and 2: new sections, then removed sections. */
export function sectionLines(previousBody: string, nextBody: string): WhatsNewLine[] {
  const { added, removed } = sectionChanges(previousBody, nextBody);
  return [
    ...added.map((h): WhatsNewLine => ({ rule: "new_section", text: `New section: ${h.label}.` })),
    ...removed.map((h): WhatsNewLine => ({ rule: "removed_section", text: `Removed section: ${h.label}.` })),
  ];
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Index of the first whole-phrase, case-insensitive match, or -1. */
function mentionIndex(text: string, name: string): number {
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(name).replace(/\s+/g, "\\s+")}(?![\\p{L}\\p{N}])`, "iu");
  return re.exec(text)?.index ?? -1;
}

/** Names from `- **Name**` items under the nearest preceding heading that names people. */
function boldNames(body: string): string[] {
  const names: string[] = [];
  let underPeople = false;
  for (const { line, inFence } of bodyLines(body)) {
    if (inFence) continue;
    const h = HEADING_ANY.exec(line);
    if (h) {
      const key = normalizeHeading(h[1]);
      underPeople = PEOPLE_WORDS.some((w) => key.includes(w));
      continue;
    }
    if (!underPeople) continue;
    const m = BOLD_ITEM.exec(line);
    const name = m?.[1].replace(/\s+/g, " ").trim().replace(/[:,.;]+$/, "");
    if (name) names.push(name);
  }
  return names;
}

function distinctNames(names: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of names.map((n) => n.trim()).filter(Boolean)) {
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

/** Rule 3: names the new text mentions and the old did not, then the reverse. */
export function peopleLines(previousBody: string, nextBody: string, personNames: string[]): WhatsNewLine[] {
  const gained = (names: string[]) =>
    names
      .map((name) => ({ name, at: mentionIndex(nextBody, name) }))
      .filter((c) => c.at >= 0 && mentionIndex(previousBody, c.name) < 0);
  const lost = (names: string[]) =>
    names
      .map((name) => ({ name, at: mentionIndex(previousBody, name) }))
      .filter((c) => c.at >= 0 && mentionIndex(nextBody, c.name) < 0);

  // Person rows come first so their spelling wins when a bold item names the same person.
  const newNames = gained(distinctNames([...personNames, ...boldNames(nextBody)]));
  const goneNames = lost(distinctNames([...personNames, ...boldNames(previousBody)]));
  const byAppearance = (a: { at: number }, b: { at: number }) => a.at - b.at;
  return [
    ...newNames.sort(byAppearance).map((c): WhatsNewLine => ({ rule: "people", text: `Now mentions ${c.name}.` })),
    ...goneNames.sort(byAppearance).map((c): WhatsNewLine => ({ rule: "people", text: `No longer mentions ${c.name}.` })),
  ];
}
