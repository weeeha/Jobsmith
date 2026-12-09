import { sql } from "drizzle-orm";
import { pgTable, text, timestamp, jsonb, date, integer, check, unique } from "drizzle-orm/pg-core";
import { user } from "./auth";

export const profile = pgTable("profile", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  headline: text("headline"),
  resumeMd: text("resume_md"),
  preferences: jsonb("preferences").notNull().default({}),
  prep: jsonb("prep").notNull().default({}),
  documents: jsonb("documents").notNull().default({}),
  // Feed settings document, read tolerantly like preferences (lib/feed/settings.ts).
  feed: jsonb("feed").notNull().default({}),
  // The Me document (lib/me/doc.ts), read tolerantly; each section has its own writer (setMeKeys).
  me: jsonb("me").notNull().default({}),
  // The daily feed-scoring reservation row: the count applies to the day in the profile zone.
  feedScoreDay: date("feed_score_day", { mode: "string" }),
  feedScoreCount: integer("feed_score_count").notNull().default(0),
  timezone: text("timezone").notNull().default("UTC"),
  packId: text("pack_id").notNull().default("product-design"),
  packVersion: integer("pack_version").notNull().default(1),
  searchStartedOn: date("search_started_on", { mode: "string" }),
  // Hosted: the normalized sign-up address (lib/auth/address.ts), unique so one
  // person holds one live account. Null for accounts made before hosted mode.
  emailKey: text("email_key"),
  termsVersion: text("terms_version"),
  termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
  lastSeenOn: date("last_seen_on", { mode: "string" }),
  // Null until the user saves or skips the welcome page; existing rows are
  // backfilled to the migration time so nobody is walked through it late.
  onboardedAt: timestamp("onboarded_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
},
(t) => [
  check(
    "profile_pack_id_format",
    sql`${t.packId} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(${t.packId}) between 3 and 40`,
  ),
  check("profile_pack_version_min", sql`${t.packVersion} >= 1`),
  unique("profile_email_key_unique").on(t.emailKey),
]);
