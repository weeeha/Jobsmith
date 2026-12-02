import { pgTable, text, uuid, integer, timestamp, foreignKey, check, index, unique } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth";
import { opportunity } from "./pipeline";
import { artifact } from "./artifact";

export const SPEAK_ITEM_KINDS = ["word", "phrase", "fix"] as const;
export type SpeakItemKind = (typeof SPEAK_ITEM_KINDS)[number];

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(", "));

// One Words, Phrases or Fixes line of a speaking sheet, rebuilt from the
// document every time it is saved. Checks key on `item_key`, not on these
// rows, so a line that did not change keeps its check across versions.
export const speakItem = pgTable(
  "speak_item",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    opportunityId: uuid("opportunity_id").notNull(),
    artifactId: uuid("artifact_id").notNull(),
    artifactKey: text("artifact_key").notNull(),
    artifactVersion: integer("artifact_version").notNull(),
    kind: text("kind", { enum: [...SPEAK_ITEM_KINDS] }).notNull(),
    groupName: text("group_name"),
    position: integer("position").notNull(),
    text: text("text").notNull(),
    // The respelling of a word, or what was said for a fix.
    detail: text("detail"),
    note: text("note"),
    itemKey: text("item_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("speak_item_artifact_position_unique").on(t.artifactId, t.position),
    index("speak_item_user_key_idx").on(t.userId, t.itemKey),
    index("speak_item_job_key_idx").on(t.userId, t.opportunityId, t.artifactKey),
    foreignKey({
      name: "speak_item_artifact_fk",
      columns: [t.userId, t.artifactId],
      foreignColumns: [artifact.userId, artifact.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "speak_item_opportunity_fk",
      columns: [t.userId, t.opportunityId],
      foreignColumns: [opportunity.userId, opportunity.id],
    }).onDelete("cascade"),
    check("speak_item_kind_check", sql`${t.kind} in (${inList(SPEAK_ITEM_KINDS)})`),
  ],
);

// A clean take, ticked by the user. Unticking deletes the row.
export const speakCheck = pgTable(
  "speak_check",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    itemKey: text("item_key").notNull(),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
  },
  (t) => [unique("speak_check_user_key_unique").on(t.userId, t.itemKey)],
);
