import { diffUnits, sectionOf, type DiffRow } from "./diff";
import { unitsForDiff } from "./units";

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

// Rule 4: numbers inside changed pairs

const NUMBER_RE =
  /(?<![\p{L}\p{N}]|\d[.,])([$€£¥]?)(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+\.\d+|\d+)(%|[kMB])?(?![\p{L}\p{N}]|\.\d)/gu;

type Token = { token: string; index: number };

function tokensWithIndex(text: string): Token[] {
  const out: Token[] = [];
  for (const m of text.matchAll(NUMBER_RE)) {
    const [token, prefix, core, suffix] = m;
    const year = !prefix && !suffix && /^(19|20)\d{2}$/.test(core);
    const shaped = /[,.]/.test(core) || prefix !== "" || (suffix ?? "") !== "";
    if (year || shaped) out.push({ token, index: m.index });
  }
  return out;
}

/** Number tokens: `1,200`, `3.5`, `12%`, `$40k`, `3.5M` and plain years 1900 to 2099. */
export function numberTokens(text: string): string[] {
  return tokensWithIndex(text).map((t) => t.token);
}

type UnitToken = Token & { unit: string };

function unitTokens(units: string[]): UnitToken[] {
  return units.flatMap((unit) => tokensWithIndex(unit).map((t) => ({ ...t, unit })));
}

const MAX_LABEL_CHARS = 60;

/** Text before a colon that precedes the token on its line, markdown stripped; null when there is none. */
function colonLabel(unit: string, tokenIndex: number): string | null {
  const prefix = unit
    .slice(0, tokenIndex)
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "")
    .replace(/^#+\s+/, "")
    .replace(/[*_`~]/g, "");
  const m = /^([^:]+?)\s*:(?!\/\/)/.exec(prefix);
  const label = m?.[1].trim();
  return label && label.length <= MAX_LABEL_CHARS ? label : null;
}

function sectionLabel(rows: DiffRow[], index: number): string | null {
  const heading = sectionOf(rows, index).replace(/^##\s+/, "");
  return heading ? headingLabel(heading) : null;
}

function diffRows(previousBody: string, nextBody: string): DiffRow[] | null {
  const diff = diffUnits(unitsForDiff(previousBody), unitsForDiff(nextBody));
  return diff.ok ? diff.rows : null;
}

/** Rule 4: at most 4 lines. */
export function numberLines(previousBody: string, nextBody: string): WhatsNewLine[] {
  const rows = diffRows(previousBody, nextBody);
  if (!rows) return [];
  const out: WhatsNewLine[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < rows.length && out.length < WHATS_NEW_MAX_NUMBERS; i++) {
    const row = rows[i];
    if (row.type !== "change") continue;
    const before = unitTokens(row.removed);
    const after = unitTokens(row.added);
    if (before.length === 0 || before.length !== after.length) continue;
    for (let k = 0; k < after.length && out.length < WHATS_NEW_MAX_NUMBERS; k++) {
      if (before[k].token === after[k].token) continue;
      const label = colonLabel(after[k].unit, after[k].index) ?? sectionLabel(rows, i);
      const text = `${label ? `${label}: ` : ""}${before[k].token} to ${after[k].token}.`;
      if (seen.has(text)) continue;
      seen.add(text);
      out.push({ rule: "number", text });
    }
  }
  return out;
}

// Rule 5: sources

const LINK_RE = /https?:\/\/[^\s<>"'\])]+/gi;
const MAX_SOURCES_SHOWN = 5;

function hostsOf(text: string): string[] {
  const hosts: string[] = [];
  for (const m of text.matchAll(LINK_RE)) {
    try {
      const host = new URL(m[0].replace(/[.,;:!?]+$/, "")).hostname.toLowerCase().replace(/^www\./, "");
      if (host && !hosts.includes(host)) hosts.push(host);
    } catch {
      // not a URL; skip
    }
  }
  return hosts;
}

export function sourceLines(previousBody: string, nextBody: string): WhatsNewLine[] {
  const old = new Set(hostsOf(previousBody));
  const fresh = hostsOf(nextBody).filter((h) => !old.has(h));
  if (fresh.length === 0) return [];
  const shown = fresh.slice(0, MAX_SOURCES_SHOWN).join(", ");
  const more = fresh.length > MAX_SOURCES_SHOWN ? ` and ${fresh.length - MAX_SOURCES_SHOWN} more` : "";
  const noun = fresh.length === 1 ? "source" : "sources";
  return [{ rule: "sources", text: `${fresh.length} new ${noun}: ${shown}${more}.` }];
}

// Rule 6: changed sections

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

function rowWords(row: Extract<DiffRow, { type: "change" }>): { added: number; removed: number } {
  if (!row.words) return { added: wordCount(row.added.join("")), removed: wordCount(row.removed.join("")) };
  let added = 0;
  let removed = 0;
  for (const w of row.words.left) if (w.kind === "removed") removed += wordCount(w.text);
  for (const w of row.words.right) if (w.kind === "added") added += wordCount(w.text);
  return { added, removed };
}

const plural = (n: number) => `${n} ${n === 1 ? "word" : "words"}`;

/** Rule 6: largest total first; `exclude` holds normalized headings of new and removed sections. */
export function changedSectionLines(previousBody: string, nextBody: string, exclude: Set<string>): WhatsNewLine[] {
  const rows = diffRows(previousBody, nextBody);
  if (!rows) return [];
  const sections = new Map<string, { label: string; added: number; removed: number }>();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.type !== "change") continue;
    const heading = sectionOf(rows, i).replace(/^##\s+/, "");
    const key = normalizeHeading(heading);
    if (exclude.has(key)) continue;
    const { added, removed } = rowWords(row);
    if (added + removed === 0) continue;
    const entry = sections.get(key) ?? { label: heading ? headingLabel(heading) : "Opening", added: 0, removed: 0 };
    entry.added += added;
    entry.removed += removed;
    sections.set(key, entry);
  }
  return [...sections.values()]
    .sort((a, b) => b.added + b.removed - (a.added + a.removed))
    .map((s): WhatsNewLine => {
      const parts = [s.added > 0 ? `${plural(s.added)} added` : "", s.removed > 0 ? (s.added > 0 ? `${s.removed} removed` : `${plural(s.removed)} removed`) : ""];
      return { rule: "changed_section", text: `${s.label}: ${parts.filter(Boolean).join(", ")}.` };
    });
}

/** The six rules in order, at most 12 lines. */
export function whatsNew(input: { previousBody: string; nextBody: string; personNames: string[] }): WhatsNewLine[] {
  const { previousBody, nextBody, personNames } = input;
  const changes = sectionChanges(previousBody, nextBody);
  const exclude = new Set([...changes.added, ...changes.removed].map((h) => h.key));
  return [
    ...sectionLines(previousBody, nextBody),
    ...peopleLines(previousBody, nextBody, personNames),
    ...numberLines(previousBody, nextBody),
    ...sourceLines(previousBody, nextBody),
    ...changedSectionLines(previousBody, nextBody, exclude),
  ].slice(0, WHATS_NEW_MAX_LINES);
}
