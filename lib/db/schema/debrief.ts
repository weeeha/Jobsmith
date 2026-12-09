import { pgTable, text, uuid, integer, smallint, boolean, jsonb, timestamp, foreignKey, check, index, unique, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth";
import { opportunity, stage } from "./pipeline";
import { artifact } from "./artifact";
import {
  DEBRIEF_INPUTS,
  DEBRIEF_ANALYZERS,
  DEBRIEF_STATUSES,
  SUGGESTION_KINDS,
  SUGGESTION_ANALYZERS,
  SUGGESTION_STATUSES,
  APPLY_ERRORS,
  ASK_OUTCOMES,
  QUOTE_MAX_CHARS,
  ASKED_TEXT_MAX,
} from "@/lib/debrief/values";

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(", "));

// One row per analyzed debrief document version. Single-column set-null keys
// on stage_id: a composite one would null user_id too.
export const debrief = pgTable(
  "debrief",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    opportunityId: uuid("opportunity_id").notNull(),
    stageId: uuid("stage_id").references(() => stage.id, { onDelete: "set null" }),
    artifactKey: text("artifact_key").notNull(),
    artifactId: uuid("artifact_id"),
    artifactVersion: integer("artifact_version"),
    input: text("input", { enum: [...DEBRIEF_INPUTS] }).notNull(),
    analyzer: text("analyzer", { enum: [...DEBRIEF_ANALYZERS] }),
    status: text("status", { enum: [...DEBRIEF_STATUSES] }).notNull().default("ready"),
    errorCode: text("error_code"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    rating: smallint("rating"),
    notesChars: integer("notes_chars").notNull().default(0),
    transcriptChars: integer("transcript_chars").notNull().default(0),
    truncated: boolean("truncated").notNull().default(false),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("debrief_user_id_id_unique").on(t.userId, t.id),
    uniqueIndex("debrief_artifact_unique").on(t.artifactId).where(sql`${t.artifactId} is not null`),
    index("debrief_user_opportunity_idx").on(t.userId, t.opportunityId),
    index("debrief_user_status_idx").on(t.userId, t.status),
    foreignKey({
      name: "debrief_opportunity_fk",
      columns: [t.userId, t.opportunityId],
      foreignColumns: [opportunity.userId, opportunity.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "debrief_artifact_fk",
      columns: [t.userId, t.artifactId],
      foreignColumns: [artifact.userId, artifact.id],
    }).onDelete("cascade"),
    check("debrief_input_check", sql`${t.input} in (${inList(DEBRIEF_INPUTS)})`),
    check("debrief_analyzer_check", sql`${t.analyzer} is null or ${t.analyzer} in (${inList(DEBRIEF_ANALYZERS)})`),
    check("debrief_status_check", sql`${t.status} in (${inList(DEBRIEF_STATUSES)})`),
    check("debrief_rating_check", sql`${t.rating} is null or ${t.rating} between 1 and 5`),
  ],
);

// One proposed change from a debrief. Nothing applies itself: every decision
// stays here, so nothing is proposed twice.
export const debriefSuggestion = pgTable(
  "debrief_suggestion",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    debriefId: uuid("debrief_id").notNull(),
    opportunityId: uuid("opportunity_id").notNull(),
    stageId: uuid("stage_id").references(() => stage.id, { onDelete: "set null" }),
    position: integer("position").notNull(),
    kind: text("kind", { enum: [...SUGGESTION_KINDS] }).notNull(),
    analyzer: text("analyzer", { enum: [...SUGGESTION_ANALYZERS] }).notNull(),
    payload: jsonb("payload").notNull(),
    editedPayload: jsonb("edited_payload"),
    quote: text("quote"),
    warnings: jsonb("warnings").notNull().default(sql`'[]'::jsonb`),
    questionKey: text("question_key"),
    fingerprint: text("fingerprint").notNull(),
    status: text("status", { enum: [...SUGGESTION_STATUSES] }).notNull().default("pending"),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    applyError: text("apply_error", { enum: [...APPLY_ERRORS] }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("debrief_suggestion_user_id_id_unique").on(t.userId, t.id),
    unique("debrief_suggestion_debrief_position_unique").on(t.debriefId, t.position),
    index("debrief_suggestion_fingerprint_idx").on(t.userId, t.opportunityId, t.fingerprint),
    index("debrief_suggestion_user_status_idx").on(t.userId, t.status),
    foreignKey({
      name: "debrief_suggestion_debrief_fk",
      columns: [t.userId, t.debriefId],
      foreignColumns: [debrief.userId, debrief.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "debrief_suggestion_opportunity_fk",
      columns: [t.userId, t.opportunityId],
      foreignColumns: [opportunity.userId, opportunity.id],
    }).onDelete("cascade"),
    check("debrief_suggestion_kind_check", sql`${t.kind} in (${inList(SUGGESTION_KINDS)})`),
    check("debrief_suggestion_analyzer_check", sql`${t.analyzer} in (${inList(SUGGESTION_ANALYZERS)})`),
    check("debrief_suggestion_status_check", sql`${t.status} in (${inList(SUGGESTION_STATUSES)})`),
    check("debrief_suggestion_quote_check", sql`${t.quote} is null or char_length(${t.quote}) <= ${sql.raw(String(QUOTE_MAX_CHARS))}`),
    check("debrief_suggestion_fingerprint_check", sql`${t.fingerprint} ~ '^[0-9a-f]{16}$'`),
    check("debrief_suggestion_apply_error_check", sql`${t.applyError} is null or ${t.applyError} in (${inList(APPLY_ERRORS)})`),
  ],
);

// How one question went in one round. Keyed by question_key so the rows
// survive a bank rebuild; prep_mark stays the user's own confidence.
export const askedQuestion = pgTable(
  "asked_question",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    opportunityId: uuid("opportunity_id").notNull(),
    stageId: uuid("stage_id").references(() => stage.id, { onDelete: "set null" }),
    debriefId: uuid("debrief_id").references(() => debrief.id, { onDelete: "set null" }),
    suggestionId: uuid("suggestion_id").references(() => debriefSuggestion.id, { onDelete: "set null" }),
    questionKey: text("question_key").notNull(),
    askedText: text("asked_text").notNull(),
    outcome: text("outcome", { enum: [...ASK_OUTCOMES] }).notNull(),
    askedAt: timestamp("asked_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("asked_question_user_id_id_unique").on(t.userId, t.id),
    // Plain unique on purpose: NULLS NOT DISTINCT would collide when a deleted stage sets stage_id null on several rows.
    unique("asked_question_round_key_unique").on(t.opportunityId, t.stageId, t.questionKey),
    index("asked_question_user_key_idx").on(t.userId, t.questionKey),
    index("asked_question_user_opportunity_idx").on(t.userId, t.opportunityId),
    foreignKey({
      name: "asked_question_opportunity_fk",
      columns: [t.userId, t.opportunityId],
      foreignColumns: [opportunity.userId, opportunity.id],
    }).onDelete("cascade"),
    check("asked_question_text_check", sql`char_length(${t.askedText}) <= ${sql.raw(String(ASKED_TEXT_MAX))}`),
    check("asked_question_outcome_check", sql`${t.outcome} in (${inList(ASK_OUTCOMES)})`),
  ],
);
