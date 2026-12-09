import { pgTable, text, uuid, timestamp, foreignKey, check, index, uniqueIndex } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth";
import { opportunity, person } from "./pipeline";

export const MESSAGE_DIRECTIONS = ["in", "out"] as const;
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];
export const MESSAGE_CHANNELS = ["email", "linkedin", "phone", "other"] as const;
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number];
export const MESSAGE_SOURCES = ["manual", "claude"] as const;
export type MessageSource = (typeof MESSAGE_SOURCES)[number];
/** The longest body a message keeps, in characters. */
export const MESSAGE_BODY_MAX = 100_000;

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(", "));

// One email, LinkedIn message or call note on a job, added by hand or filed
// by Claude through the bridge. `counterpart` keeps the other party's name
// even when no person is linked or the linked person is deleted later.
export const message = pgTable(
  "message",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    opportunityId: uuid("opportunity_id").notNull(),
    // Single-column so a deleted person nulls only this column; the scoped
    // insert and update check the person belongs to the same user.
    personId: uuid("person_id").references(() => person.id, { onDelete: "set null" }),
    direction: text("direction", { enum: [...MESSAGE_DIRECTIONS] }).notNull(),
    channel: text("channel", { enum: [...MESSAGE_CHANNELS] }).notNull(),
    counterpart: text("counterpart").notNull(),
    subject: text("subject"),
    bodyMd: text("body_md").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull(),
    source: text("source", { enum: [...MESSAGE_SOURCES] }).notNull(),
    externalId: text("external_id"),
    threadKey: text("thread_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("message_user_opportunity_sent_idx").on(t.userId, t.opportunityId, t.sentAt.desc()),
    uniqueIndex("message_external_id_uq")
      .on(t.userId, t.opportunityId, t.externalId)
      .where(sql`${t.externalId} is not null`),
    foreignKey({
      name: "message_opportunity_fk",
      columns: [t.userId, t.opportunityId],
      foreignColumns: [opportunity.userId, opportunity.id],
    }).onDelete("cascade"),
    check("message_direction_check", sql`${t.direction} in (${inList(MESSAGE_DIRECTIONS)})`),
    check("message_channel_check", sql`${t.channel} in (${inList(MESSAGE_CHANNELS)})`),
    check("message_source_check", sql`${t.source} in (${inList(MESSAGE_SOURCES)})`),
    check("message_body_length_check", sql`char_length(${t.bodyMd}) <= ${sql.raw(String(MESSAGE_BODY_MAX))}`),
  ],
);
