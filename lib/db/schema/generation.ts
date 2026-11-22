import { sql } from "drizzle-orm";
import {
  pgTable,
  text,
  uuid,
  integer,
  jsonb,
  timestamp,
  index,
  check,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { opportunity, stage } from "./pipeline";
import { artifact } from "./artifact";

export const GENERATION_TASK_VALUES = [
  "extract_resume",
  "fit_brief",
  "tailored_cv",
  "cover_letter",
  "question_bank",
] as const;
export const GENERATION_STATUS_VALUES = ["running", "done", "failed"] as const;

// One row per model run that writes something for the user. Onboarding keeps its
// reviewable draft in `output` of an extract_resume row until it is saved,
// discarded or 24 hours old.
export const generation = pgTable(
  "generation",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    task: text("task", { enum: GENERATION_TASK_VALUES }).notNull(),
    runner: text("runner").notNull().default("app"),
    opportunityId: uuid("opportunity_id").references(() => opportunity.id, { onDelete: "cascade" }),
    stageId: uuid("stage_id").references(() => stage.id, { onDelete: "set null" }),
    status: text("status", { enum: GENERATION_STATUS_VALUES }).notNull().default("running"),
    inputHash: text("input_hash").notNull().default(""),
    inputs: jsonb("inputs").notNull().default({}),
    credits: integer("credits").notNull().default(0),
    artifactId: uuid("artifact_id").references(() => artifact.id, { onDelete: "set null" }),
    artifactKey: text("artifact_key"),
    modelId: text("model_id"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    ms: integer("ms"),
    errorCode: text("error_code"),
    warnings: jsonb("warnings").notNull().default([]),
    output: jsonb("output"),
    retryOf: uuid("retry_of").references((): AnyPgColumn => generation.id, { onDelete: "set null" }),
    startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    index("generation_user_status_idx").on(t.userId, t.status),
    index("generation_user_task_created_idx").on(t.userId, t.task, t.startedAt),
    index("generation_opportunity_idx").on(t.opportunityId),
    check(
      "generation_task_check",
      sql`${t.task} in ('extract_resume', 'fit_brief', 'tailored_cv', 'cover_letter', 'question_bank')`,
    ),
    check("generation_status_check", sql`${t.status} in ('running', 'done', 'failed')`),
    check("generation_runner_check", sql`${t.runner} in ('app')`),
  ],
);
