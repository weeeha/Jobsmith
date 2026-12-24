import {
  pgTable,
  text,
  uuid,
  integer,
  boolean,
  timestamp,
  jsonb,
  foreignKey,
  unique,
  uniqueIndex,
  check,
  index,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth";
import { company, opportunity } from "./pipeline";
import { WORK_MODES } from "@/lib/pipeline/values";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
};

// The values below are written out here, and lib/feed/values.ts repeats them as
// typed lists. A test compares both so a list cannot drift from its check.
const SOURCE_KINDS = ["company", "rss", "remotive", "remoteok", "jsearch"] as const;
const HEALTH = ["ok", "warning", "failing", "unsupported"] as const;
const ITEM_STATES = ["new", "seen", "saved", "dismissed", "expired"] as const;
const FIT_STATUSES = ["none", "pending", "done", "failed", "capped"] as const;
const TRIGGERS = ["cron", "command", "home", "manual", "first"] as const;
const OUTCOMES = ["ok", "partial", "not_modified", "failed", "unsupported", "skipped"] as const;

const list = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(", "));

export const feedSource = pgTable(
  "feed_source",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: SOURCE_KINDS }).notNull(),
    companyId: uuid("company_id"),
    label: text("label"),
    url: text("url"),
    params: jsonb("params").notNull().default({}),
    enabled: boolean("enabled").notNull().default(true),
    snoozedUntil: timestamp("snoozed_until", { withTimezone: true }),
    intervalHours: integer("interval_hours").notNull().default(6),
    nextScanAt: timestamp("next_scan_at", { withTimezone: true }).defaultNow().notNull(),
    leaseUntil: timestamp("lease_until", { withTimezone: true }),
    lastScanAt: timestamp("last_scan_at", { withTimezone: true }),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    health: text("health", { enum: HEALTH }).notNull().default("ok"),
    errorCode: text("error_code"),
    consecutiveFailures: integer("consecutive_failures").notNull().default(0),
    etag: text("etag"),
    lastModified: text("last_modified"),
    robotsCheckedAt: timestamp("robots_checked_at", { withTimezone: true }),
    robotsAllowed: boolean("robots_allowed"),
    listedCount: integer("listed_count").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    unique("feed_source_user_id_id_unique").on(t.userId, t.id),
    uniqueIndex("feed_source_user_company_unique").on(t.userId, t.companyId).where(sql`${t.companyId} is not null`),
    index("feed_source_due_idx").on(t.nextScanAt).where(sql`${t.enabled}`),
    foreignKey({
      name: "feed_source_company_fk",
      columns: [t.userId, t.companyId],
      foreignColumns: [company.userId, company.id],
    }).onDelete("cascade"),
    check("feed_source_kind_check", sql`${t.kind} in (${list(SOURCE_KINDS)})`),
    check("feed_source_company_check", sql`(${t.kind} = 'company') = (${t.companyId} is not null)`),
    check("feed_source_interval_check", sql`${t.intervalHours} in (3, 6, 12, 24)`),
    check("feed_source_health_check", sql`${t.health} in (${list(HEALTH)})`),
    check("feed_source_label_check", sql`${t.label} is null or char_length(${t.label}) <= 80`),
  ],
);

export const feedItem = pgTable(
  "feed_item",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    sourceId: uuid("source_id").notNull(),
    companyId: uuid("company_id").references(() => company.id, { onDelete: "set null" }),
    externalId: text("external_id").notNull(),
    url: text("url").notNull(),
    companyName: text("company_name").notNull(),
    roleTitle: text("role_title").notNull(),
    location: text("location"),
    workMode: text("work_mode", { enum: WORK_MODES }),
    compMin: integer("comp_min"),
    compMax: integer("comp_max"),
    compCurrency: text("comp_currency"),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    postingMd: text("posting_md"),
    listingHash: text("listing_hash").notNull(),
    bodyHash: text("body_hash"),
    dedupeHash: text("dedupe_hash").notNull(),
    duplicateOfId: uuid("duplicate_of_id").references((): AnyPgColumn => feedItem.id, { onDelete: "set null" }),
    opportunityId: uuid("opportunity_id").references(() => opportunity.id, { onDelete: "set null" }),
    state: text("state", { enum: ITEM_STATES }).notNull().default("new"),
    stateChangedAt: timestamp("state_changed_at", { withTimezone: true }).defaultNow().notNull(),
    filterPass: boolean("filter_pass").notNull().default(true),
    filterFailed: text("filter_failed").array().notNull().default(sql`'{}'::text[]`),
    fitStatus: text("fit_status", { enum: FIT_STATUSES }).notNull().default("none"),
    fitScore: integer("fit_score"),
    fit: jsonb("fit"),
    detailFetchedAt: timestamp("detail_fetched_at", { withTimezone: true }),
    detailAttempts: integer("detail_attempts").notNull().default(0),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).defaultNow().notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
    changedAt: timestamp("changed_at", { withTimezone: true }),
    goneAt: timestamp("gone_at", { withTimezone: true }),
    missingScans: integer("missing_scans").notNull().default(0),
    notifiedAt: timestamp("notified_at", { withTimezone: true }),
    attribution: text("attribution"),
    ...timestamps,
  },
  (t) => [
    unique("feed_item_user_id_id_unique").on(t.userId, t.id),
    unique("feed_item_source_external_unique").on(t.sourceId, t.externalId),
    index("feed_item_user_state_seen_idx").on(t.userId, t.state, t.firstSeenAt),
    index("feed_item_user_dedupe_idx").on(t.userId, t.dedupeHash),
    index("feed_item_pending_idx").on(t.userId, t.fitStatus).where(sql`${t.fitStatus} = 'pending'`),
    foreignKey({
      name: "feed_item_source_fk",
      columns: [t.userId, t.sourceId],
      foreignColumns: [feedSource.userId, feedSource.id],
    }).onDelete("cascade"),
    check("feed_item_state_check", sql`${t.state} in (${list(ITEM_STATES)})`),
    check("feed_item_fit_status_check", sql`${t.fitStatus} in (${list(FIT_STATUSES)})`),
    check("feed_item_work_mode_check", sql`${t.workMode} in ('remote', 'hybrid', 'onsite')`),
    check(
      "feed_item_fit_score_check",
      sql`${t.fitScore} is null or (${t.fitScore} >= 0 and ${t.fitScore} <= 100)`,
    ),
    check("feed_item_url_check", sql`${t.url} like 'http://%' or ${t.url} like 'https://%'`),
    check(
      "feed_item_lengths_check",
      sql`char_length(${t.externalId}) <= 200 and char_length(${t.url}) <= 2048 and char_length(${t.companyName}) <= 200 and char_length(${t.roleTitle}) <= 200 and (${t.location} is null or char_length(${t.location}) <= 200)`,
    ),
    check("feed_item_posting_check", sql`${t.postingMd} is null or char_length(${t.postingMd}) <= 40000`),
  ],
);

export const scanRun = pgTable(
  "scan_run",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    sourceId: uuid("source_id").notNull(),
    trigger: text("trigger", { enum: TRIGGERS }).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    outcome: text("outcome", { enum: OUTCOMES }).notNull(),
    errorCode: text("error_code"),
    requests: integer("requests").notNull().default(0),
    listed: integer("listed").notNull().default(0),
    newItems: integer("new_items").notNull().default(0),
    changedItems: integer("changed_items").notNull().default(0),
    missingItems: integer("missing_items").notNull().default(0),
    expiredItems: integer("expired_items").notNull().default(0),
    filteredOut: integer("filtered_out").notNull().default(0),
    details: integer("details").notNull().default(0),
    ms: integer("ms").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index("scan_run_source_started_idx").on(t.sourceId, t.startedAt),
    foreignKey({
      name: "scan_run_source_fk",
      columns: [t.userId, t.sourceId],
      foreignColumns: [feedSource.userId, feedSource.id],
    }).onDelete("cascade"),
    check("scan_run_trigger_check", sql`${t.trigger} in (${list(TRIGGERS)})`),
    check("scan_run_outcome_check", sql`${t.outcome} in (${list(OUTCOMES)})`),
  ],
);
