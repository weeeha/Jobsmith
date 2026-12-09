import { parseMe, type MeDoc } from "./doc";

// What a fill proposes: any of the document's sections, each only when found.
export type MeProposalSections = Partial<Omit<MeDoc, "version">>;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const NOW_WORDS = /^(now|present|current|today|ongoing)$/i;
const BULLET = /^\s*(?:[-*•])\s+(.*)$/;
const SEPARATOR = String.raw`(?:to|until|-|–|—)`;
const MONTH_YEAR = String.raw`(?:[A-Za-z]{3,9}\.?\s+\d{4}|\d{1,2}/\d{4}|\d{4}-\d{2}|\d{4})`;
const RANGE = new RegExp(`(${MONTH_YEAR})\\s*${SEPARATOR}\\s*(${MONTH_YEAR}|now|present|current|today|ongoing)\\b`, "i");

function toDate(raw: string): string | null {
  const t = raw.trim().replace(/\.$/, "");
  let m = /^(\d{4})-(\d{2})$/.exec(t);
  if (m) return `${m[1]}-${m[2]}`;
  m = /^(\d{1,2})\/(\d{4})$/.exec(t);
  if (m) return `${m[2]}-${m[1].padStart(2, "0")}`;
  m = /^([A-Za-z]{3,9})\.?\s+(\d{4})$/.exec(t);
  if (m) {
    const i = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    return i < 0 ? null : `${m[2]}-${String(i + 1).padStart(2, "0")}`;
  }
  return /^\d{4}$/.test(t) ? t : null;
}

/** A date range anywhere in a line: start and end ("now" gives a null end), or null. */
function readRange(line: string): { start: string; end: string | null; rest: string } | null {
  const m = RANGE.exec(line);
  if (!m) return null;
  const start = toDate(m[1]);
  const end = NOW_WORDS.test(m[2]) ? null : toDate(m[2]);
  if (start === null || (end === null && !NOW_WORDS.test(m[2]))) return null;
  return { start, end, rest: (line.slice(0, m.index) + line.slice(m.index + m[0].length)).trim() };
}

/** "Role at Company" or "Role, Company": the part before and the part after. */
function splitHeading(text: string): [string, string] | null {
  const at = /^(.+?)\s+at\s+(.+)$/i.exec(text);
  if (at) return [at[1].trim(), at[2].trim()];
  const comma = text.indexOf(",");
  if (comma > 0) return [text.slice(0, comma).trim(), text.slice(comma + 1).trim()];
  return null;
}

type Block = { title: string; lines: string[] };

function sections(md: string): { name: string; byHeading: Map<string, string[]> } {
  const byHeading = new Map<string, string[]>();
  let name = "";
  let current: string[] | null = null;
  for (const line of md.replace(/\r\n?/g, "\n").split("\n")) {
    const h1 = /^#\s+(.+?)\s*#*\s*$/.exec(line);
    if (h1 && name === "") {
      name = h1[1].trim();
      current = null;
      continue;
    }
    const h2 = /^##\s+(.+?)\s*#*\s*$/.exec(line);
    if (h2) {
      const key = h2[1].trim().toLowerCase();
      current = byHeading.get(key) ?? [];
      byHeading.set(key, current);
      continue;
    }
    if (current) current.push(line);
  }
  return { name, byHeading };
}

function blocks(lines: string[]): Block[] {
  const out: Block[] = [];
  for (const line of lines) {
    const h3 = /^###\s+(.+?)\s*#*\s*$/.exec(line);
    if (h3) out.push({ title: h3[1].trim(), lines: [] });
    else out.at(-1)?.lines.push(line);
  }
  return out;
}

function firstOf(map: Map<string, string[]>, keys: string[]): string[] | undefined {
  for (const k of keys) {
    const v = map.get(k);
    if (v) return v;
  }
  return undefined;
}

function readAbout(lines: string[]): string {
  return lines
    .join("\n")
    .split(/\n\s*\n/)
    .map((p) => p.split("\n").map((l) => l.trim()).filter(Boolean).join(" "))
    .filter(Boolean)
    .join("\n\n");
}

function readExperience(lines: string[]) {
  const roles = [];
  for (const b of blocks(lines)) {
    const split = splitHeading(b.title);
    if (!split) continue;
    const range = b.lines.map((l) => (BULLET.test(l) ? null : readRange(l))).find((r) => r !== null) ?? null;
    if (!range) continue;
    const points = b.lines.map((l) => BULLET.exec(l)?.[1].trim()).filter((p): p is string => !!p);
    roles.push({ role: split[0], company: split[1], start: range.start, end: range.end, points });
  }
  return roles;
}

function readSkills(lines: string[]) {
  const groups: { name: string; skills: string[] }[] = [];
  const loose: string[] = [];
  const list = (s: string) => s.split(",").map((v) => v.trim()).filter(Boolean);
  for (const raw of lines) {
    const text = (BULLET.exec(raw)?.[1] ?? raw).trim();
    if (text === "") continue;
    const colon = /^([^:]{1,60}):\s+(.+)$/.exec(text);
    if (colon) groups.push({ name: colon[1].trim(), skills: list(colon[2]) });
    else loose.push(...list(text));
  }
  if (loose.length > 0) groups.push({ name: "Skills", skills: loose });
  return groups;
}

function readEducation(lines: string[]) {
  const out = [];
  for (const b of blocks(lines)) {
    const split = splitHeading(b.title);
    const range = b.lines.map((l) => readRange(l)).find((r) => r !== null) ?? null;
    if (!range) continue;
    // "Degree at School" or "Degree, School"; a heading that is only a school has no detail.
    out.push({ school: split ? split[1] : b.title, detail: split ? split[0] : "", start: range.start, end: range.end });
  }
  return out;
}

/** The fallback reader: known headings only, nothing guessed, clipped by parseMe. */
export function readMeFromMarkdown(md: string): MeProposalSections {
  const { name, byHeading } = sections(md);
  const about = firstOf(byHeading, ["about", "summary"]);
  const experience = firstOf(byHeading, ["experience", "work experience"]);
  const skills = firstOf(byHeading, ["skills"]);
  const education = firstOf(byHeading, ["education"]);
  const doc = parseMe({
    name,
    about: about ? readAbout(about) : "",
    experience: experience ? readExperience(experience) : [],
    skills: skills ? readSkills(skills) : [],
    education: education ? readEducation(education) : [],
  });
  return proposalFrom(doc);
}

/** Only the sections that hold something. Name alone is not a proposal. */
export function proposalFrom(doc: MeDoc): MeProposalSections {
  const out: MeProposalSections = {};
  if (doc.about) out.about = doc.about;
  if (doc.experience.length > 0) out.experience = doc.experience;
  if (doc.skills.some((g) => g.skills.length > 0)) out.skills = doc.skills;
  if (doc.education.length > 0) out.education = doc.education;
  if (doc.links.length > 0) out.links = doc.links;
  if (Object.keys(out).length === 0) return out;
  if (doc.name) out.name = doc.name;
  if (doc.location) out.location = doc.location;
  return out;
}
