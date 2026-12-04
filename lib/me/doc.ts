import { z } from "zod";

// The profile.me document (Me page, document v1). Pure: no db, drizzle or schema imports,
// because lib/mcp reads it. Read tolerantly, item by item; saved strictly, per section.
export const ME_LIMITS = {
  name: 120,
  location: 120,
  headline: 200,
  about: 2000,
  links: 6,
  linkLabel: 60,
  linkUrl: 300,
  roles: 20,
  roleText: 120,
  points: 6,
  point: 300,
  skillGroups: 12,
  groupName: 60,
  skills: 30,
  skill: 60,
  education: 6,
  school: 120,
  detail: 200,
} as const;

export type MeLink = { id: string; label: string; url: string };
export type MeRole = {
  id: string;
  role: string;
  company: string;
  start: string;
  end: string | null;
  points: string[];
};
export type MeSkillGroup = { id: string; name: string; skills: string[] };
export type MeEducation = { id: string; school: string; detail: string; start: string; end: string | null };
export type MeDoc = {
  version: 1;
  name: string;
  location: string;
  about: string;
  links: MeLink[];
  experience: MeRole[];
  skills: MeSkillGroup[];
  education: MeEducation[];
};

export const EMPTY_ME: MeDoc = {
  version: 1,
  name: "",
  location: "",
  about: "",
  links: [],
  experience: [],
  skills: [],
  education: [],
};

/**
 * The name the Me header shows: the Me name, else the account's. The self-hosted owner's
 * account is created with its email as its name, so that one counts as no name ("").
 */
export function meDisplayName(meName: string, account: { name: string; email: string }): string {
  if (meName.trim() !== "") return meName;
  const name = account.name.trim();
  return name !== "" && name.toLowerCase() !== account.email.trim().toLowerCase() ? account.name : "";
}

export const ME_SECTIONS = ["header", "about", "experience", "skills", "education"] as const;
export type MeSection = (typeof ME_SECTIONS)[number];

const DATE = /^\d{4}(-(0[1-9]|1[0-2]))?$/;
const date = z.string().regex(DATE, "Use a year or a year and month, like 2021 or 2021-06.");
// Year-only start means January, year-only end means December: "2020" covers the whole year.
function monthKey(value: string, whenYearOnly: number): number {
  return Number(value.slice(0, 4)) * 100 + (value.length > 4 ? Number(value.slice(5, 7)) : whenYearOnly);
}
function endsBeforeStart(start: string, end: string | null): boolean {
  return end !== null && monthKey(end, 12) < monthKey(start, 1);
}
const text = (max: number, what: string) =>
  z.string().trim().max(max, `Keep ${what} under ${max} characters.`);
const required = (max: number, what: string) =>
  text(max, what).min(1, `Add ${what}.`);
// An id is made on save when the form sent none.
const id = z.string().min(1).catch(() => crypto.randomUUID()).default(() => crypto.randomUUID());

function safeUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

const linkSchema = z.object({
  id,
  label: required(ME_LIMITS.linkLabel, "a label"),
  url: text(ME_LIMITS.linkUrl, "the link")
    .min(1, "Add a link.")
    .refine(safeUrl, "Use a link that starts with http:// or https://."),
});

const roleSchema = z
  .object({
    id,
    role: required(ME_LIMITS.roleText, "a role"),
    company: required(ME_LIMITS.roleText, "a company"),
    start: date,
    end: date.nullable(),
    points: z
      .array(required(ME_LIMITS.point, "a point"))
      .max(ME_LIMITS.points, `Keep it to ${ME_LIMITS.points} points.`),
  })
  .refine((r) => !endsBeforeStart(r.start, r.end), { message: "The end comes before the start.", path: ["end"] });

const groupSchema = z.object({
  id,
  name: required(ME_LIMITS.groupName, "a group name"),
  skills: z
    .array(required(ME_LIMITS.skill, "a skill"))
    .max(ME_LIMITS.skills, `Keep it to ${ME_LIMITS.skills} skills per group.`),
});

const educationSchema = z
  .object({
    id,
    school: required(ME_LIMITS.school, "a school"),
    detail: text(ME_LIMITS.detail, "the detail"),
    start: date,
    end: date.nullable(),
  })
  .refine((r) => !endsBeforeStart(r.start, r.end), { message: "The end comes before the start.", path: ["end"] });

function refineUniqueIds(list: { id: string }[], ctx: z.RefinementCtx) {
  const seen = new Set<string>();
  list.forEach((item, i) => {
    if (seen.has(item.id)) ctx.addIssue({ code: "custom", message: "Two items share an id.", path: [i, "id"] });
    seen.add(item.id);
  });
}

const skillsSchema = z
  .array(groupSchema)
  .max(ME_LIMITS.skillGroups, `Keep it to ${ME_LIMITS.skillGroups} groups.`)
  .superRefine((groups, ctx) => {
    refineUniqueIds(groups, ctx);
    const seen = new Set<string>();
    groups.forEach((g, gi) =>
      g.skills.forEach((skill, si) => {
        const key = skill.toLowerCase();
        if (seen.has(key)) ctx.addIssue({ code: "custom", message: `"${skill}" is listed twice.`, path: [gi, "skills", si] });
        seen.add(key);
      }),
    );
  });

export const meSectionSchemas: Record<MeSection, z.ZodType> = {
  header: z.object({
    name: text(ME_LIMITS.name, "the name"),
    headline: text(ME_LIMITS.headline, "the headline"),
    location: text(ME_LIMITS.location, "the location"),
    links: z.array(linkSchema).max(ME_LIMITS.links, `Keep it to ${ME_LIMITS.links} links.`).superRefine(refineUniqueIds),
  }),
  about: z.object({ about: text(ME_LIMITS.about, "About") }),
  experience: z.object({
    experience: z.array(roleSchema).max(ME_LIMITS.roles, `Keep it to ${ME_LIMITS.roles} roles.`).superRefine(refineUniqueIds),
  }),
  skills: z.object({ skills: skillsSchema }),
  education: z.object({
    education: z.array(educationSchema).max(ME_LIMITS.education, `Keep it to ${ME_LIMITS.education} entries.`).superRefine(refineUniqueIds),
  }),
};

// Tolerant read: a bad field falls back to empty, a bad item is dropped, a long list is cut,
// and a bad entry inside a nested list (a point, a skill) is dropped without losing its item.
function stableStringify(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v) ?? "null";
}

// FNV-1a, 32 bit: an id for an item that has none, the same on every read of the same content.
function derivedId(item: Record<string, unknown>, salt: number): string {
  const { id: _id, ...rest } = item;
  void _id;
  const s = stableStringify(rest) + (salt ? `#${salt}` : "");
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `i${h.toString(16).padStart(8, "0")}`;
}

function cleanList(raw: unknown, entry: z.ZodType<string>, limit: number): unknown {
  if (!Array.isArray(raw)) return raw;
  const out: string[] = [];
  for (const e of raw) {
    const r = entry.safeParse(e);
    if (r.success) out.push(r.data);
    if (out.length >= limit) break;
  }
  return out;
}

function items<T extends { id: string }>(
  raw: unknown,
  schema: z.ZodType<T>,
  limit: number,
  prepare: (item: Record<string, unknown>) => Record<string, unknown> = (i) => i,
): T[] {
  if (!Array.isArray(raw)) return [];
  const out: T[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    let item = prepare({ ...(entry as Record<string, unknown>) });
    if (typeof item.id !== "string" || item.id === "") item = { ...item, id: derivedId(item, 0) };
    const parsed = schema.safeParse(item);
    if (!parsed.success) continue;
    const data = parsed.data;
    if (seen.has(data.id)) {
      let salt = 1;
      while (seen.has(derivedId(item, salt))) salt++;
      data.id = derivedId(item, salt);
    }
    seen.add(data.id);
    out.push(data);
    if (out.length >= limit) break;
  }
  return out;
}

const pointEntry = required(ME_LIMITS.point, "a point");
const skillEntry = required(ME_LIMITS.skill, "a skill");
const prepareRole = (i: Record<string, unknown>) => ({ ...i, points: cleanList(i.points, pointEntry, ME_LIMITS.points) });
const prepareGroup = (i: Record<string, unknown>) => ({ ...i, skills: cleanList(i.skills, skillEntry, ME_LIMITS.skills) });

const str = (max: number) => z.string().trim().max(max).catch("");

export function parseMe(raw: unknown): MeDoc {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const skills = items(o.skills, groupSchema, ME_LIMITS.skillGroups, prepareGroup);
  // A skill appears once per document: later copies are dropped, empty groups kept.
  const seen = new Set<string>();
  for (const g of skills) {
    g.skills = g.skills.filter((s) => {
      const key = s.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  return {
    version: 1,
    name: str(ME_LIMITS.name).parse(o.name),
    location: str(ME_LIMITS.location).parse(o.location),
    about: str(ME_LIMITS.about).parse(o.about),
    links: items(o.links, linkSchema, ME_LIMITS.links),
    experience: items(o.experience, roleSchema, ME_LIMITS.roles, prepareRole),
    skills,
    education: items(o.education, educationSchema, ME_LIMITS.education),
  };
}

/** True when the section holds nothing yet. The header counts name, location and links. */
export function isMeEmpty(doc: MeDoc, section: MeSection): boolean {
  switch (section) {
    case "header":
      return !doc.name && !doc.location && doc.links.length === 0;
    case "about":
      return doc.about.trim() === "";
    case "experience":
      return doc.experience.length === 0;
    case "skills":
      return doc.skills.every((g) => g.skills.length === 0);
    case "education":
      return doc.education.length === 0;
  }
}
