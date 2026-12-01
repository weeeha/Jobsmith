import { z } from "zod";
import { STAGE_KIND_LIST, FIXED_KINDS, MIDDLE_KINDS, type StageKind, type MiddleKind } from "@/lib/pipeline/kinds";
import {
  WORK_MODES,
  STAGE_FORMATS,
  PERSON_ROLES,
  CLOSED_REASONS,
  type WorkMode,
  type StageFormat,
  type PersonRole,
  type ClosedReason,
} from "@/lib/pipeline/values";
import { SENIORITY_VALUES, type SeniorityValue } from "@/lib/preferences/schema";
import { HEADLINE_MAX } from "@/lib/profile";

export const PACK_SCHEMA_ID = "jobsmith-pack/v1";
export const PACK_MAX_BYTES = 64 * 1024;
export const PACK_ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const PACK_LIMITS = {
  idMin: 3,
  idMax: 40,
  versionMin: 1,
  versionMax: 9999,
  nameMax: 40,
  descriptionMax: 160,
  labelMax: 40,
  columnMax: 24,
  seniorityMin: 2,
  seniorityMax: 9,
  seniorityLabelMax: 24,
  suggestionsMax: 12,
  suggestionMax: 80, // LIST_ENTRY_MAX of Preferences
  extractScoreAddendumMax: 1000,
  generateAddendumMax: 1500, // generate fields, callCard, research
  questionCountMin: 4,
  questionCountMax: 20,
  sectionsMax: 8,
  sectionNameMax: 60,
  seedJobsMax: 8,
  seedPeopleMax: 3,
  seedNotesMax: 2,
  seedNoteMax: 300,
  inDaysMin: 1,
  inDaysMax: 14,
} as const;

export type PackStage = { label: string; column: string; hidden: boolean };
export type PackSeedJob = {
  company: string;
  roleTitle: string;
  location: string;
  workMode: WorkMode;
  stage: StageKind;
  schedule?: { inDays: number; format: StageFormat };
  people?: { name: string; role: PersonRole; title?: string }[];
  notes?: string[];
  closed?: ClosedReason;
};
export type Pack = {
  schema: typeof PACK_SCHEMA_ID;
  id: string;
  version: number;
  name: string;
  description: string;
  stages: Record<StageKind, PackStage>;
  seniority: { value: SeniorityValue; label: string }[];
  titleSuggestions: string[];
  titleExcludeSuggestions: string[];
  prompts: {
    extractPosting: string;
    scoreFit: string;
    generate: { fitBrief: string; tailoredCv: string; coverLetter: string; questionBank: string };
    callCard: string;
    research: string;
  };
  prep: { questionCounts: Record<MiddleKind, number>; sections: Record<MiddleKind, string[]> };
  seed?: { headline: string; jobs: PackSeedJob[] };
};
export type PackIssue = { path: string; message: string };

const L = PACK_LIMITS;

function text(min: number, max: number, minMessage: string, maxMessage: string) {
  return z.string().trim().min(min, minMessage).max(max, maxMessage);
}

function enumOf<const T extends readonly [string, ...string[]]>(values: T) {
  return z.enum(values, { error: `must be one of ${values.join(", ")}` });
}

function textList(max: number, entryMax: number, listMessage: string) {
  return z.array(text(1, entryMax, `1 to ${entryMax} characters`, `at most ${entryMax} characters`)).max(max, listMessage);
}

function addendum(max: number) {
  return z.string().max(max, `at most ${max} characters`).default("");
}

const stageSchema = z.strictObject({
  label: text(1, L.labelMax, "1 to 40 characters", "1 to 40 characters"),
  column: text(1, L.columnMax, "1 to 24 characters", "at most 24 characters"),
  hidden: z.boolean().default(false),
});

const stagesShape = Object.fromEntries(STAGE_KIND_LIST.map((kind) => [kind, stageSchema])) as Record<
  StageKind,
  typeof stageSchema
>;

const FIXED_NAMES: Record<(typeof FIXED_KINDS)[number], string> = {
  saved: "Saved",
  applied: "Applied",
  offer: "Offer",
};

const stagesSchema = z.strictObject(stagesShape).superRefine((stages, ctx) => {
  for (const kind of FIXED_KINDS) {
    const name = FIXED_NAMES[kind];
    if (stages[kind].label !== name) ctx.addIssue({ code: "custom", path: [kind, "label"], message: `must be ${name}` });
    if (stages[kind].column !== name) ctx.addIssue({ code: "custom", path: [kind, "column"], message: `must be ${name}` });
    if (stages[kind].hidden) ctx.addIssue({ code: "custom", path: [kind, "hidden"], message: "cannot be hidden" });
  }
  const seen = new Set<string>();
  for (const kind of STAGE_KIND_LIST) {
    const key = stages[kind].label.toLocaleLowerCase();
    if (seen.has(key)) {
      ctx.addIssue({ code: "custom", path: [kind, "label"], message: "duplicates another stage label" });
    }
    seen.add(key);
  }
  if (MIDDLE_KINDS.every((kind) => stages[kind].hidden)) {
    ctx.addIssue({
      code: "custom",
      message: "at least one of the four middle stages must stay visible",
    });
  }
});

const seniorityEntry = z.strictObject({
  value: z.enum(SENIORITY_VALUES, { error: "not a known level" }),
  label: text(1, L.seniorityLabelMax, "1 to 24 characters", "at most 24 characters"),
});

const seniorityList = z
  .array(seniorityEntry)
  .min(L.seniorityMin, "2 to 9 levels")
  .max(L.seniorityMax, "2 to 9 levels")
  .superRefine((entries, ctx) => {
    const seen = new Set<string>();
    entries.forEach((entry, index) => {
      if (seen.has(entry.value)) {
        ctx.addIssue({ code: "custom", path: [index, "value"], message: "duplicate level" });
      }
      seen.add(entry.value);
    });
  });

const promptsSchema = z
  .strictObject({
    extractPosting: addendum(L.extractScoreAddendumMax),
    scoreFit: addendum(L.extractScoreAddendumMax),
    generate: z
      .strictObject({
        fitBrief: addendum(L.generateAddendumMax),
        tailoredCv: addendum(L.generateAddendumMax),
        coverLetter: addendum(L.generateAddendumMax),
        questionBank: addendum(L.generateAddendumMax),
      })
      .prefault({}),
    callCard: addendum(L.generateAddendumMax),
    research: addendum(L.generateAddendumMax),
  })
  .prefault({});

function perMiddleKind<T extends z.ZodType>(item: T) {
  return z.strictObject(Object.fromEntries(MIDDLE_KINDS.map((kind) => [kind, item])) as Record<MiddleKind, T>);
}

const prepSchema = z.strictObject({
  questionCounts: perMiddleKind(
    z
      .number({ error: "4 to 20" })
      .int("4 to 20")
      .min(L.questionCountMin, "4 to 20")
      .max(L.questionCountMax, "4 to 20"),
  ),
  sections: perMiddleKind(
    z
      .array(text(1, L.sectionNameMax, "1 to 60 characters", "at most 60 characters"))
      .max(L.sectionsMax, "at most 8 sections")
      .default([]),
  ),
});

const seedJobSchema = z.strictObject({
  company: text(1, 100, "1 to 100 characters", "1 to 100 characters"),
  roleTitle: text(1, 120, "1 to 120 characters", "1 to 120 characters"),
  location: text(1, 100, "1 to 100 characters", "1 to 100 characters"),
  workMode: enumOf(WORK_MODES),
  stage: enumOf(STAGE_KIND_LIST),
  schedule: z
    .strictObject({
      inDays: z
        .number({ error: "1 to 14" })
        .int("1 to 14")
        .min(L.inDaysMin, "1 to 14")
        .max(L.inDaysMax, "1 to 14"),
      format: enumOf(STAGE_FORMATS),
    })
    .optional(),
  people: z
    .array(
      z.strictObject({
        name: text(1, 80, "1 to 80 characters", "1 to 80 characters"),
        role: enumOf(PERSON_ROLES),
        title: text(1, 80, "1 to 80 characters", "1 to 80 characters").optional(),
      }),
    )
    .max(L.seedPeopleMax, "at most 3 people")
    .optional(),
  notes: z
    .array(z.string())
    .superRefine((notes, ctx) => {
      if (notes.length > L.seedNotesMax || notes.some((n) => n.length > L.seedNoteMax)) {
        ctx.addIssue({ code: "custom", message: "at most 2 notes of 300 characters" });
      }
    })
    .optional(),
  closed: enumOf(CLOSED_REASONS).optional(),
});

const seedSchema = z.strictObject({
  headline: text(1, HEADLINE_MAX, "1 to 200 characters", "1 to 200 characters"),
  jobs: z.array(seedJobSchema).min(1, "at least 1 job").max(L.seedJobsMax, "at most 8 jobs"),
});

export const packSchema = z.strictObject({
  schema: z.literal(PACK_SCHEMA_ID, { error: `must be "${PACK_SCHEMA_ID}"` }),
  id: z
    .string()
    .min(L.idMin, "lowercase words joined by hyphens, 3 to 40 characters")
    .max(L.idMax, "lowercase words joined by hyphens, 3 to 40 characters")
    .regex(PACK_ID_PATTERN, "lowercase words joined by hyphens, 3 to 40 characters"),
  version: z
    .number({ error: "a whole number from 1 to 9999" })
    .int("a whole number from 1 to 9999")
    .min(L.versionMin, "a whole number from 1 to 9999")
    .max(L.versionMax, "a whole number from 1 to 9999"),
  name: text(1, L.nameMax, "1 to 40 characters", "at most 40 characters"),
  description: text(0, L.descriptionMax, "at most 160 characters", "at most 160 characters").default(""),
  stages: stagesSchema,
  seniority: seniorityList,
  titleSuggestions: textList(L.suggestionsMax, L.suggestionMax, "at most 12 entries").default([]),
  titleExcludeSuggestions: textList(L.suggestionsMax, L.suggestionMax, "at most 12 entries").default([]),
  prompts: promptsSchema,
  prep: prepSchema,
  seed: seedSchema.optional(),
});

function describeIssue(issue: z.core.$ZodIssue): PackIssue {
  const parentPath = issue.path.map(String).join(".");
  if (issue.code === "unrecognized_keys") {
    return { path: parentPath, message: `unknown key: ${issue.keys.join(", ")}` };
  }
  if (issue.code === "invalid_type") {
    const missing = /received undefined/.test(issue.message);
    return { path: parentPath, message: missing ? "required" : issue.message.replace(/^Invalid input: /, "") };
  }
  return { path: parentPath, message: issue.message };
}

export function parsePack(raw: unknown): { ok: true; pack: Pack } | { ok: false; issues: PackIssue[] } {
  const parsed = packSchema.safeParse(raw);
  if (parsed.success) return { ok: true, pack: parsed.data as Pack };
  return { ok: false, issues: parsed.error.issues.map(describeIssue) };
}

export function packRef(pack: Pick<Pack, "id" | "version">): string {
  return `${pack.id}@${pack.version}`;
}
