import type { FetchFailure } from "@/lib/intake/fetch-guard";
import pkg from "../../package.json";

// Every constant, enum and limit of Feed, in one place (plan README, Contract).
// lib/db/schema/feed.ts writes the same value lists beside its check
// constraints; tests/unit/feed-values.test.ts compares the two.

export const FEED_SOURCE_KINDS = ["company", "rss", "remotive", "remoteok", "jsearch"] as const;
export type FeedSourceKind = (typeof FEED_SOURCE_KINDS)[number];
export const FEED_HEALTH = ["ok", "warning", "failing", "unsupported"] as const;
export type FeedHealth = (typeof FEED_HEALTH)[number];
export const FEED_ITEM_STATES = ["new", "seen", "saved", "dismissed", "expired"] as const;
export type FeedItemState = (typeof FEED_ITEM_STATES)[number];
export const FEED_FIT_STATUSES = ["none", "pending", "done", "failed", "capped"] as const;
export type FeedFitStatus = (typeof FEED_FIT_STATUSES)[number];
export const SCAN_TRIGGERS = ["cron", "command", "home", "manual", "first"] as const;
export type ScanTrigger = (typeof SCAN_TRIGGERS)[number];
export const SCAN_OUTCOMES = ["ok", "partial", "not_modified", "failed", "unsupported", "skipped"] as const;
export type ScanOutcome = (typeof SCAN_OUTCOMES)[number];
export const UNSUPPORTED_CODES = [
  "robots_disallowed",
  "script_rendered",
  "no_job_links",
  "login_required",
  "no_link",
] as const;
export type UnsupportedCode = (typeof UNSUPPORTED_CODES)[number];
// FetchFailure includes "rate_limited"; robots_unreachable ends a scan as skipped; over_limit marks a partial scan.
export type ScanErrorCode = FetchFailure | "unreadable" | UnsupportedCode | "robots_unreachable" | "over_limit";

export const SCAN_INTERVALS = [3, 6, 12, 24] as const;
export const DEFAULT_INTERVAL_HOURS = 6;
export const PRESET_MIN_INTERVAL_HOURS = 12;

export const FEED_LIMITS = {
  companiesPerUser: 100,
  otherSourcesPerUser: 20,
  itemsPerUser: 3000,
  entriesPerListing: 500,
  leverPages: 10,
  leverPageSize: 50,
  careerLinks: 300,
  rssItems: 200,
  detailCallsPerSource: 10,
  detailAttempts: 3,
  requestsPerUserPerPass: 300,
  retentionDays: 90,
  aggregatorExpiryDays: 30,
  scanRunKeepDays: 30,
  deliveryKeepDays: 30,
  retentionRowsPerRun: 500,
} as const;

export const TIMING = {
  sourceCeilingMs: 60_000,
  leaseMs: 300_000,
  minBudgetToStartMs: 30_000,
  checkNowSpacingMs: 600_000,
  homeOverdueMs: 5_400_000,
  homeRunSpacingMs: 900_000,
  jitterMax: 0.1,
  maxBackoffHours: 48,
  hostGapApiMs: 500,
  hostGapOtherMs: 2_000,
  inFlightMax: 4,
  robotsRecheckMs: 86_400_000,
  homeBudgetMs: 20_000,
  manualBudgetMs: 30_000,
  firstBudgetMs: 20_000,
  firstDetailCalls: 3,
  commandBudgetDefaultMs: 600_000,
  commandBudgetMaxMs: 3_600_000,
  cronBudgetMaxMs: 120_000,
  cronBudgetReserveMs: 10_000,
} as const;

export const SCRIPT_RENDERED_HOSTS = ["myworkdayjobs.com", "icims.com", "taleo.net", "successfactors.com"] as const;
export const JOB_PATH_SEGMENTS = ["jobs", "job", "careers", "positions", "openings", "roles"] as const;

// Lower-case navigation words: an anchor whose whole text is one of these is not a role.
export const NAV_WORDS: readonly string[] = [
  "careers",
  "all jobs",
  "jobs",
  "apply",
  "apply now",
  "back",
  "view all",
  "open positions",
  "see all jobs",
  "join us",
  "learn more",
];

export function feedUserAgent(version: string): string {
  return `Jobsmith/${version} (job feed; +https://github.com/weeeha/Jobsmith)`;
}
export const FEED_USER_AGENT: string = feedUserAgent(pkg.version);

export const SNOOZE_DAYS = [1, 7, 30] as const;
export const SCORE_DEFAULTS = { scoresPerDay: 30, instanceCeiling: 100, capRetryDays: 7, taskDayCap: 60 } as const;

// Milestone 19: the presets. Remotive's categories come from its public API documentation
// (https://github.com/remotive-com/remote-jobs-api, categories at /api/remote-jobs/categories).
// GUESS (2026-12-15): the categories endpoint could not be read from the build machine, so this list
// is Remotive's long-standing set; check it against the live endpoint before shipping.
export const REMOTIVE_CATEGORIES = [
  "software-dev",
  "customer-support",
  "design",
  "marketing",
  "sales-business",
  "product",
  "project-management",
  "data",
  "devops",
  "finance",
  "human-resources",
  "qa",
  "writing",
  "all-others",
] as const;

// Remote OK's API ignores its old `tag` parameter (it answers the same list either way), so the
// reader fetches the one list and keeps the entries whose tags include the chosen one.
// GUESS: a short list of common Remote OK tags, picked for a design and product search.
export const REMOTEOK_TAGS = [
  "design",
  "designer",
  "ux",
  "ui",
  "product",
  "product-designer",
  "dev",
  "engineer",
  "frontend",
  "backend",
  "full-stack",
  "devops",
  "data",
  "marketing",
  "sales",
  "support",
  "writing",
  "finance",
] as const;

// Keyword search (JSearch reads Google for Jobs). The country is JSearch's ISO code.
export const SEARCH_COUNTRIES = {
  ca: "Canada",
  us: "United States",
  gb: "United Kingdom",
  ie: "Ireland",
  de: "Germany",
  fr: "France",
  nl: "Netherlands",
  es: "Spain",
  pt: "Portugal",
  pl: "Poland",
  au: "Australia",
  nz: "New Zealand",
  in: "India",
  sg: "Singapore",
} as const;
export const SEARCH_QUERY_MAX = 120;
// JSearch's free plan allows 200 requests a month and one check is one request, so a search
// starts at once a day.
export const SEARCH_DEFAULT_INTERVAL_HOURS = 24;

// Remotive and Remote OK ask for a link back to the posting on their site and their name as the source.
export const PRESET_ATTRIBUTION = { remotive: "Remotive", remoteok: "Remote OK", jsearch: "JSearch" } as const;
export type PresetKind = keyof typeof PRESET_ATTRIBUTION;
export const isPresetKind = (kind: string): kind is PresetKind => kind in PRESET_ATTRIBUTION;
export const isAggregatorKind = (kind: string): boolean => kind === "rss" || isPresetKind(kind);

export const SOURCE_KIND_LABELS: Record<FeedSourceKind, string> = {
  company: "Company",
  rss: "RSS or Atom feed",
  remotive: "Remotive",
  remoteok: "Remote OK",
  jsearch: "Keyword search",
};
