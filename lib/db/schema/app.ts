import { pgTable, text, timestamp, jsonb, date } from "drizzle-orm/pg-core";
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
  searchStartedOn: date("search_started_on", { mode: "string" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
