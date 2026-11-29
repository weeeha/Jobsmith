import { pgTable, text, uuid, timestamp, foreignKey, unique, check, index } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth";
import { company } from "./pipeline";

export const COMPANY_ALIAS_SOURCES = ["rename", "merge"] as const;
export type CompanyAliasSource = (typeof COMPANY_ALIAS_SOURCES)[number];

// An old or other name of a company. A name key belongs to one company or to
// one alias of the same user, never both: rename, merge, intake and Track
// check both tables inside their transaction (lib/companies/match.ts).
export const companyAlias = pgTable(
  "company_alias",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    companyId: uuid("company_id").notNull(),
    name: text("name").notNull(),
    nameKey: text("name_key").notNull(),
    source: text("source", { enum: [...COMPANY_ALIAS_SOURCES] }).notNull(),
    // The id of a company that no longer exists, kept for the audit: no foreign key.
    mergedCompanyId: uuid("merged_company_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("company_alias_user_id_idx").on(t.userId),
    unique("company_alias_user_name_key_unique").on(t.userId, t.nameKey),
    foreignKey({
      name: "company_alias_company_fk",
      columns: [t.userId, t.companyId],
      foreignColumns: [company.userId, company.id],
    }).onDelete("cascade"),
    check("company_alias_source_check", sql`${t.source} in ('rename', 'merge')`),
  ],
);
