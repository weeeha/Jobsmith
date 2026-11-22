import { sql } from "drizzle-orm";
import { pgTable, text, timestamp, jsonb, date, integer, check } from "drizzle-orm/pg-core";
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
  timezone: text("timezone").notNull().default("UTC"),
  packId: text("pack_id").notNull().default("product-design"),
  packVersion: integer("pack_version").notNull().default(1),
  searchStartedOn: date("search_started_on", { mode: "string" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
},
(t) => [
  check(
    "profile_pack_id_format",
    sql`${t.packId} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(${t.packId}) between 3 and 40`,
  ),
  check("profile_pack_version_min", sql`${t.packVersion} >= 1`),
]);
