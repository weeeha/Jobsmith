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

export const ME_SECTIONS = ["header", "about", "experience", "skills", "education"] as const;
export type MeSection = (typeof ME_SECTIONS)[number];

const DATE = /^\d{4}(-(0[1-9]|1[0-2]))?$/;
const date = z.string().regex(DATE, "Use a year or a year and month, like 2021 or 2021-06.");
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
  .refine((r) => r.end === null || r.end >= r.start, { message: "The end comes before the start.", path: ["end"] });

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
  .refine((r) => r.end === null || r.end >= r.start, { message: "The end comes before the start.", path: ["end"] });

function duplicateSkill(groups: { skills: string[] }[]): string | null {
  const seen = new Set<string>();
  for (const g of groups) {
    for (const skill of g.skills) {
      const key = skill.toLowerCase();
      if (seen.has(key)) return skill;
      seen.add(key);
    }
  }
  return null;
}

const skillsSchema = z
  .array(groupSchema)
  .max(ME_LIMITS.skillGroups, `Keep it to ${ME_LIMITS.skillGroups} groups.`)
  .superRefine((groups, ctx) => {
    const dup = duplicateSkill(groups);
    if (dup) ctx.addIssue({ code: "custom", message: `"${dup}" is listed twice.` });
  });

export const meSectionSchemas: Record<MeSection, z.ZodType> = {
  header: z.object({
    name: text(ME_LIMITS.name, "the name"),
    headline: text(ME_LIMITS.headline, "the headline"),
    location: text(ME_LIMITS.location, "the location"),
    links: z.array(linkSchema).max(ME_LIMITS.links, `Keep it to ${ME_LIMITS.links} links.`),
  }),
  about: z.object({ about: text(ME_LIMITS.about, "About") }),
  experience: z.object({
    experience: z.array(roleSchema).max(ME_LIMITS.roles, `Keep it to ${ME_LIMITS.roles} roles.`),
  }),
  skills: z.object({ skills: skillsSchema }),
  education: z.object({
    education: z.array(educationSchema).max(ME_LIMITS.education, `Keep it to ${ME_LIMITS.education} entries.`),
  }),
};

// Tolerant read: a bad field falls back to empty, a bad item is dropped, a long list is cut.
function items<T>(raw: unknown, schema: z.ZodType<T>, limit: number): T[] {
  if (!Array.isArray(raw)) return [];
  const out: T[] = [];
  for (const item of raw) {
    const parsed = schema.safeParse(item);
    if (parsed.success) out.push(parsed.data);
    if (out.length >= limit) break;
  }
  return out;
}

const str = (max: number) => z.string().trim().max(max).catch("");

export function parseMe(raw: unknown): MeDoc {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const skills = items(o.skills, groupSchema, ME_LIMITS.skillGroups);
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
    experience: items(o.experience, roleSchema, ME_LIMITS.roles),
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
