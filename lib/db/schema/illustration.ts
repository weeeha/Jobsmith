import {
  pgTable,
  text,
  uuid,
  boolean,
  timestamp,
  jsonb,
  customType,
  foreignKey,
  unique,
  check,
  index,
  primaryKey,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth";
import { opportunity } from "./pipeline";

export const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType() {
    return "bytea";
  },
});

// Literal lists live here for now; lib/illustrate/values.ts may re-export them.
export const ILLUSTRATION_STYLE_KEYS = ["card", "comic", "gpt", "collage", "surreal"] as const;
export const CHARACTER_FAMILIES = ["card", "comic", "surreal", "gpt"] as const;
export const ILLUSTRATION_STATUSES = ["pending", "done", "failed"] as const;

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
};

export const jobIllustration = pgTable(
  "job_illustration",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    opportunityId: uuid("opportunity_id").notNull(),
    // Null until describe_scene has run.
    scene: jsonb("scene"),
    style: text("style", { enum: ILLUSTRATION_STYLE_KEYS }).notNull(),
    status: text("status", { enum: ILLUSTRATION_STATUSES }).notNull().default("pending"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    image: bytea("image"),
    modelId: text("model_id"),
    error: text("error"),
    ...timestamps,
  },
  (t) => [
    unique("job_illustration_opportunity_style_unique").on(t.opportunityId, t.style),
    index("job_illustration_user_created_idx").on(t.userId, t.createdAt),
    foreignKey({
      name: "job_illustration_opportunity_fk",
      columns: [t.userId, t.opportunityId],
      foreignColumns: [opportunity.userId, opportunity.id],
    }).onDelete("cascade"),
    check(
      "job_illustration_style_check",
      sql`${t.style} in ('card', 'comic', 'gpt', 'collage', 'surreal')`,
    ),
    check("job_illustration_status_check", sql`${t.status} in ('pending', 'done', 'failed')`),
  ],
);

// One character sheet per style family, so a style that shares a family
// reuses the same sheet and the face stays consistent.
export const userCharacter = pgTable(
  "user_character",
  {
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    family: text("family", { enum: CHARACTER_FAMILIES }).notNull(),
    status: text("status", { enum: ILLUSTRATION_STATUSES }).notNull().default("pending"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    image: bytea("image"),
    accepted: boolean("accepted").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    primaryKey({ name: "user_character_pk", columns: [t.userId, t.family] }),
    check("user_character_family_check", sql`${t.family} in ('card', 'comic', 'surreal', 'gpt')`),
    check("user_character_status_check", sql`${t.status} in ('pending', 'done', 'failed')`),
  ],
);

export const userCharacterPhoto = pgTable("user_character_photo", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  image: bytea("image").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// One row per image run actually claimed, so the daily cap counts every
// draw, including repeated redos of one row (which overwrite started_at).
export const illustrationRun = pgTable(
  "illustration_run",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["job", "character"] }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("illustration_run_user_created_idx").on(t.userId, t.createdAt),
    check("illustration_run_kind_check", sql`${t.kind} in ('job', 'character')`),
  ],
);
