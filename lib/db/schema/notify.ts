import { pgTable, text, uuid, integer, timestamp, jsonb, date, unique, uniqueIndex, check, index } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
};

// Written out here; lib/notify/values.ts repeats them as typed lists and a test compares both.
const CHANNELS = ["telegram", "email", "fake"] as const;
const DELIVERY_KINDS = ["digest", "link_confirm"] as const;
const DELIVERY_STATUSES = ["sent", "failed", "skipped"] as const;
const LINK_STATUSES = ["pending", "linked", "blocked", "unlinked"] as const;

const list = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(", "));

// One alert batch. It never changes after insert except read_at. `kind` is open text (decision D29):
// Home and Debrief add kinds later, so the column has a length check and no list.
export const notification = pgTable(
  "notification",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    href: text("href").notNull(),
    itemIds: jsonb("item_ids").notNull().default([]),
    readAt: timestamp("read_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    unique("notification_user_id_id_unique").on(t.userId, t.id),
    index("notification_user_read_created_idx").on(t.userId, t.readAt, t.createdAt),
    check("notification_kind_check", sql`char_length(${t.kind}) between 1 and 40`),
    check("notification_title_check", sql`char_length(${t.title}) between 1 and 120`),
    check("notification_body_check", sql`char_length(${t.body}) <= 1000`),
    check("notification_href_check", sql`${t.href} like '/%' and char_length(${t.href}) <= 300`),
  ],
);

// A log written after each attempt, never a queue (spec 4).
export const notificationDelivery = pgTable(
  "notification_delivery",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    channel: text("channel", { enum: CHANNELS }).notNull(),
    kind: text("kind", { enum: DELIVERY_KINDS }).notNull(),
    notificationIds: jsonb("notification_ids").notNull().default([]),
    status: text("status", { enum: DELIVERY_STATUSES }).notNull(),
    attempts: integer("attempts").notNull().default(1),
    errorCode: text("error_code"),
    providerMessageId: text("provider_message_id"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index("notification_delivery_user_channel_idx").on(t.userId, t.channel, t.createdAt),
    check("notification_delivery_channel_check", sql`${t.channel} in (${list(CHANNELS)})`),
    check("notification_delivery_kind_check", sql`${t.kind} in (${list(DELIVERY_KINDS)})`),
    check("notification_delivery_status_check", sql`${t.status} in (${list(DELIVERY_STATUSES)})`),
  ],
);

// One per user; `user_id` is the key.
export const telegramLink = pgTable(
  "telegram_link",
  {
    userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
    status: text("status", { enum: LINK_STATUSES }).notNull().default("pending"),
    chatId: text("chat_id"),
    codeHash: text("code_hash"),
    codeExpiresAt: timestamp("code_expires_at", { withTimezone: true }),
    linkedAt: timestamp("linked_at", { withTimezone: true }),
    lastErrorCode: text("last_error_code"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("telegram_link_chat_id_unique").on(t.chatId).where(sql`${t.chatId} is not null`),
    index("telegram_link_code_hash_idx").on(t.codeHash).where(sql`${t.codeHash} is not null`),
    check("telegram_link_status_check", sql`${t.status} in (${list(LINK_STATUSES)})`),
  ],
);

// A row exists while the user can receive on that channel.
export const notifyChannel = pgTable(
  "notify_channel",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    channel: text("channel", { enum: CHANNELS }).notNull(),
    nextDigestAt: timestamp("next_digest_at", { withTimezone: true }),
    sentThrough: timestamp("sent_through", { withTimezone: true }),
    sentDay: date("sent_day", { mode: "string" }),
    sentToday: integer("sent_today").notNull().default(0),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
    lastErrorCode: text("last_error_code"),
    ...timestamps,
  },
  (t) => [
    unique("notify_channel_user_channel_unique").on(t.userId, t.channel),
    index("notify_channel_due_idx").on(t.nextDigestAt),
    check("notify_channel_channel_check", sql`${t.channel} in (${list(CHANNELS)})`),
  ],
);
