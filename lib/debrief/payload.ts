import { z } from "zod";
import { type Result, ok, fail } from "@/lib/result";
import { STAGE_KIND_LIST } from "@/lib/pipeline/kinds";
import { CLOSED_REASONS } from "@/lib/pipeline/values";
import { LIBRARY_BODY_MAX, LIBRARY_TITLE_MAX } from "@/lib/library/items";
import { MARK_LEVELS } from "@/lib/prep/values";
import { ASKED_TEXT_MAX, ASK_OUTCOMES, type SuggestionKind } from "./values";

// Every payload carries `v` so a later shape can be told from this one. Zod
// objects drop unknown keys, so a stored edit never carries stray fields.
const version = z.literal(1, { message: "This suggestion is from a newer version of Jobsmith." });
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Use a date like 2026-11-10." });
const text = (max: number, empty: string) =>
  z.string().trim().min(1, { message: empty }).max(max, { message: `Keep this to ${max.toLocaleString("en-US")} characters or fewer.` });

export const askedPayloadSchema = z.object({
  v: version,
  askedText: text(ASKED_TEXT_MAX, "Write the question that was asked."),
  outcome: z.enum(ASK_OUTCOMES, { message: "Choose held, wobbled, missed or unclear." }),
  reason: z.string().max(2000).nullable(),
  match: z
    .object({
      questionKey: z.string().min(1),
      artifactKey: z.string().nullable(),
      number: z.number().int().nullable(),
      questionText: z.string(),
      similarity: z.number().min(0).max(1),
    })
    .nullable(),
  candidates: z.array(
    z.object({
      questionKey: z.string().min(1),
      questionText: z.string(),
      number: z.number().int().nullable(),
      similarity: z.number().min(0).max(1),
    }),
  ),
  markTo: z.enum(MARK_LEVELS, { message: "Choose shaky, okay or solid." }).nullable(),
  newQuestion: z
    .object({
      question: text(ASKED_TEXT_MAX, "Write the question to add."),
      spine: z.string().max(500).nullable(),
      say: z.string().max(LIBRARY_BODY_MAX).nullable(),
      bankKey: z.string().min(1, { message: "Choose a bank for the question." }),
    })
    .nullable(),
});

export const libraryPayloadSchema = z.object({
  v: version,
  mode: z.enum(["create", "append"], { message: "Choose create or append." }),
  itemId: z.string().nullable(),
  kind: z.enum(["story", "answer"], { message: "Choose story or answer." }),
  title: text(LIBRARY_TITLE_MAX, "Give the item a title."),
  bodyMd: z.string().max(LIBRARY_BODY_MAX),
  questionKey: z.string().nullable(),
  tags: z.array(z.string()),
});

export const followUpPayloadSchema = z.object({
  v: version,
  text: text(500, "Write the follow-up."),
  dueOn: date.nullable(),
});

export const outcomePayloadSchema = z.object({
  v: version,
  rating: z.number().int().min(1, { message: "Rate it from 1 to 5." }).max(5, { message: "Rate it from 1 to 5." }).nullable(),
  summaryMd: z.string().max(8000),
});

export const pipelinePayloadSchema = z.object({
  v: version,
  action: z.enum(["move", "close"], { message: "Choose move or close." }),
  kind: z.enum(STAGE_KIND_LIST).nullable(),
  reason: z.enum(CLOSED_REASONS).nullable(),
});

export type AskedPayload = z.infer<typeof askedPayloadSchema>;
export type LibraryPayload = z.infer<typeof libraryPayloadSchema>;
export type FollowUpPayload = z.infer<typeof followUpPayloadSchema>;
export type OutcomePayload = z.infer<typeof outcomePayloadSchema>;
export type PipelinePayload = z.infer<typeof pipelinePayloadSchema>;
export type SuggestionPayload = AskedPayload | LibraryPayload | FollowUpPayload | OutcomePayload | PipelinePayload;

const SCHEMAS = {
  asked: askedPayloadSchema,
  library: libraryPayloadSchema,
  follow_up: followUpPayloadSchema,
  outcome: outcomePayloadSchema,
  pipeline: pipelinePayloadSchema,
} as const;

type PayloadFor<K extends SuggestionKind> = z.infer<(typeof SCHEMAS)[K]>;

export function parsePayload<K extends SuggestionKind>(kind: K, value: unknown): Result<PayloadFor<K>, "invalid"> {
  const parsed = SCHEMAS[kind].safeParse(value);
  if (!parsed.success) return fail("invalid", parsed.error.issues[0]?.message ?? "This suggestion is not valid.");
  return ok(parsed.data as PayloadFor<K>);
}
