import { type Result, ok, fail } from "@/lib/result";
import type { Scoped, FeedSourceRow, CompanyRow, FeedItemRow } from "@/lib/db/scoped";
import { fetchAtsPosting } from "@/lib/intake/ats";
import type { AtsBoardRef } from "@/lib/intake/ats/match";
import type { GuardedFetch } from "@/lib/intake/fetch-guard";
import { isLoginWalled } from "@/lib/intake/values";
import { loadFitProfile } from "@/lib/fit/profile";
import { applyDetail, applyListing, recordDetailFailure, type ApplyCounts } from "./items";
import { nextHealth, nextScanAt, type HealthOutcome } from "./health";
import { logFeedError, logScan } from "./log";
import { recordAtsFound } from "./sources";
import { readAshby } from "./listing/ashby";
import { readCareersDetail, readCareersPage } from "./listing/careers-page";
import { readGreenhouse } from "./listing/greenhouse";
import { readLever } from "./listing/lever";
import { readRss } from "./listing/rss";
import { JSEARCH_HOST, readJSearch } from "./listing/jsearch";
import { readRemoteOk, readRemotive } from "./listing/presets";
import type { Listing, ListingReader, ReaderDeps, ReaderResult, ReaderSource } from "./listing/types";
import {
  FEED_LIMITS,
  TIMING,
  UNSUPPORTED_CODES,
  type FeedSourceKind,
  type ScanErrorCode,
  type ScanOutcome,
  type ScanTrigger,
  type UnsupportedCode,
} from "./values";

export type ScanInput = { trigger: ScanTrigger; now: Date; budgetMs: number; maxDetailCalls: number };
export type ScanDeps = { fetch: GuardedFetch; now: () => Date; rand: () => number; jsearchKey?: string | null };
export type ScanReport = {
  sourceId: string;
  kind: FeedSourceKind;
  host: string | null;
  outcome: ScanOutcome;
  errorCode: ScanErrorCode | null;
  requests: number;
  listed: number;
  newItems: number;
  changedItems: number;
  missingItems: number;
  expiredItems: number;
  filteredOut: number;
  details: number;
  ms: number;
  retryAfterSeconds: number | null;
};

const VENDORS = ["greenhouse", "ashby", "lever"] as const;
type Vendor = (typeof VENDORS)[number];
const isVendor = (kind: string | null): kind is Vendor => kind !== null && (VENDORS as readonly string[]).includes(kind);
const isUnsupported = (code: ScanErrorCode): code is UnsupportedCode => (UNSUPPORTED_CODES as readonly string[]).includes(code);

export function readerSourceFor(source: FeedSourceRow, company: CompanyRow | null): ReaderSource {
  const ats: AtsBoardRef | null =
    company && isVendor(company.atsKind) && company.atsOrg
      ? { kind: company.atsKind, org: company.atsOrg, region: company.atsRegion }
      : null;
  return {
    kind: source.kind,
    companyName: company?.name ?? source.label,
    ats,
    careersUrl: company?.careersUrl ?? null,
    url: source.url,
    params: (source.params ?? {}) as Record<string, string>,
    etag: source.etag,
    lastModified: source.lastModified,
    robotsCheckedAt: source.robotsCheckedAt,
    robotsAllowed: source.robotsAllowed,
  };
}

export function readerFor(source: ReaderSource): ListingReader | null {
  if (source.kind === "rss") return source.url ? readRss : null;
  if (source.kind === "remotive") return readRemotive;
  if (source.kind === "remoteok") return readRemoteOk;
  if (source.kind === "jsearch") return readJSearch;
  if (source.ats) return source.ats.kind === "greenhouse" ? readGreenhouse : source.ats.kind === "lever" ? readLever : readAshby;
  if (source.careersUrl) return readCareersPage;
  return null;
}

function hostFor(source: ReaderSource): string | null {
  if (source.kind === "remotive") return "remotive.com";
  if (source.kind === "remoteok") return "remoteok.com";
  if (source.kind === "jsearch") return JSEARCH_HOST;
  if (source.kind === "rss") return source.url && URL.canParse(source.url) ? new URL(source.url).hostname : null;
  if (source.ats) {
    const eu = source.ats.region === "eu" ? ".eu" : "";
    return source.ats.kind === "greenhouse" ? `boards-api${eu}.greenhouse.io` : source.ats.kind === "lever" ? `api${eu}.lever.co` : "jobs.ashbyhq.com";
  }
  if (source.careersUrl && URL.canParse(source.careersUrl)) return new URL(source.careersUrl).hostname;
  return null;
}

function precheck(source: ReaderSource): UnsupportedCode | null {
  if (source.kind !== "company" || source.ats) return null;
  if (!source.careersUrl) return "no_link";
  if (URL.canParse(source.careersUrl) && isLoginWalled(new URL(source.careersUrl))) return "login_required";
  return null;
}

async function safeRead(reader: ListingReader, source: ReaderSource, deps: ReaderDeps): Promise<ReaderResult> {
  try {
    return await reader(source, deps);
  } catch (error) {
    logFeedError(null, error);
    return fail("unreadable", "unreadable");
  }
}

export async function scanSource(
  s: Scoped,
  sourceId: string,
  input: ScanInput,
  deps: ScanDeps,
): Promise<Result<ScanReport, "not_found">> {
  const source = await s.feedSource.getById(sourceId);
  if (!source) return fail("not_found", "not_found");
  const company = source.companyId ? await s.company.getById(source.companyId) : null;
  const reader = readerSourceFor(source, company);
  const started = deps.now();

  const report: ScanReport = {
    sourceId,
    kind: source.kind,
    host: hostFor(reader),
    outcome: "ok",
    errorCode: null,
    requests: 0,
    listed: 0,
    newItems: 0,
    changedItems: 0,
    missingItems: 0,
    expiredItems: 0,
    filteredOut: 0,
    details: 0,
    ms: 0,
    retryAfterSeconds: null,
  };

  const signal = AbortSignal.timeout(Math.max(1, Math.min(TIMING.sourceCeilingMs, input.budgetMs)));
  const readerDeps = { fetch: deps.fetch, now: deps.now, signal, jsearchKey: deps.jsearchKey };

  let health: HealthOutcome = "success";
  let listing: Listing | null = null;
  let robots: { checkedAt: Date; allowed: boolean } | null = null;
  let counts: ApplyCounts | null = null;

  const unsupported = precheck(reader);
  // A search whose key was taken away waits; it is not the source that failed.
  const keyless = source.kind === "jsearch" && !deps.jsearchKey;
  const read = unsupported || keyless ? null : readerFor(reader);
  if (unsupported) {
    report.outcome = "unsupported";
    report.errorCode = unsupported;
    health = "unsupported";
  } else if (!read) {
    // A kind with no reader yet is left alone.
    report.outcome = "skipped";
    health = "skipped";
  } else {
    const result = await safeRead(read, reader, readerDeps);
    if (!result.ok) {
      report.requests = result.requests ?? 0;
      report.errorCode = result.code;
      robots = result.robots ?? null;
      if (isUnsupported(result.code)) {
        report.outcome = "unsupported";
        health = "unsupported";
      } else if (result.code === "robots_unreachable") {
        report.outcome = "skipped";
        health = "skipped";
      } else {
        report.outcome = "failed";
        health = "failure";
        report.retryAfterSeconds = result.retryAfterSeconds ?? null;
      }
    } else {
      listing = result.data;
      robots = listing.robots;
      report.requests = listing.requests;
      report.listed = listing.entries.length;
    }
  }

  let listedCount: number | undefined;
  if (listing) {
    const { preferences } = await loadFitProfile(s);
    const ctx = { now: input.now, preferences };
    if (listing.foundAts && source.companyId) await recordAtsFound(s, source.companyId, listing.foundAts);
    counts = await applyListing(s, source, listing, ctx);
    Object.assign(report, {
      newItems: counts.newItems,
      changedItems: counts.changedItems,
      missingItems: counts.missingItems,
      expiredItems: counts.expiredItems,
      filteredOut: counts.filteredOut,
    });

    if (listing.notModified) {
      report.outcome = "not_modified";
    } else {
      // A feed or preset is a window, never complete by design: what it listed is its count.
      const windowed = source.kind !== "company";
      if (listing.complete || windowed) listedCount = listing.entries.length;
      // A partial listing counts as a success for health (decision D4); the part that failed is the error code.
      if (!listing.complete && !windowed) {
        report.outcome = "partial";
        report.errorCode = listing.partialError ?? "over_limit";
      } else if (counts.overLimit) {
        report.outcome = "partial";
        report.errorCode = "over_limit";
      }
    }

    // Detail calls: new, passing items with no body, newest first.
    const detailAts = listing.foundAts ?? reader.ats;
    // Feeds and presets carry their bodies in the listing; their detail step is not built yet.
    const limit = source.kind === "company" ? Math.min(input.maxDetailCalls, FEED_LIMITS.detailCallsPerSource) : 0;
    if (!listing.notModified && limit > 0) {
      const candidates = await s.feedItem.listDetailCandidates(sourceId, FEED_LIMITS.detailAttempts, limit);
      for (const item of candidates) {
        if (signal.aborted || deps.now().getTime() - started.getTime() > input.budgetMs) break;
        const outcome = await detailCall(s, item, detailAts, deps.fetch, signal, ctx);
        report.requests += 1;
        report.details += 1;
        if (outcome === "stop") break;
      }
    }
  }

  const prior = { health: source.health, consecutiveFailures: source.consecutiveFailures };
  const next = nextHealth(prior, health);
  const finished = deps.now();
  report.ms = Math.max(0, finished.getTime() - started.getTime());

  const succeeded = health === "success";
  await s.feedSource.recordScan(sourceId, {
    lastScanAt: input.now,
    ...(succeeded ? { lastSuccessAt: input.now } : {}),
    health: next.health,
    errorCode: succeeded && report.outcome !== "partial" ? null : report.errorCode,
    consecutiveFailures: next.consecutiveFailures,
    // Validators belong to the last 200 answer; a 304 keeps the stored ones.
    ...(listing && !listing.notModified ? { etag: listing.etag, lastModified: listing.lastModified } : {}),
    ...(robots ? { robotsCheckedAt: robots.checkedAt, robotsAllowed: robots.allowed } : {}),
    ...(listedCount !== undefined ? { listedCount } : {}),
    nextScanAt: nextScanAt({
      now: input.now,
      intervalHours: source.intervalHours,
      consecutiveFailures: next.consecutiveFailures,
      rand: deps.rand,
      retryAfterSeconds: report.retryAfterSeconds ?? undefined,
    }),
  });
  await s.scanRun.insert({
    sourceId,
    trigger: input.trigger,
    startedAt: input.now,
    endedAt: finished,
    outcome: report.outcome,
    errorCode: report.errorCode,
    requests: report.requests,
    listed: report.listed,
    newItems: report.newItems,
    changedItems: report.changedItems,
    missingItems: report.missingItems,
    expiredItems: report.expiredItems,
    filteredOut: report.filteredOut,
    details: report.details,
    ms: report.ms,
  });
  logScan(report, input.trigger);
  return ok(report);
}

// One detail call. Greenhouse and Ashby read the posting through the vendor's adapter, a careers
// page through its own reader; a Lever body already came with the listing.
async function detailCall(
  s: Scoped,
  item: FeedItemRow,
  ats: AtsBoardRef | null,
  fetch: GuardedFetch,
  signal: AbortSignal,
  ctx: { now: Date; preferences: Awaited<ReturnType<typeof loadFitProfile>>["preferences"] },
): Promise<"done" | "stop"> {
  try {
    if (ats) {
      if (ats.kind === "lever") return "done";
      const result = await fetchAtsPosting({ kind: ats.kind, org: ats.org, region: ats.region, jobId: item.externalId }, fetch, signal);
      if (!result.ok) {
        await recordDetailFailure(s, item.id);
        return result.code === "rate_limited" ? "stop" : "done";
      }
      await applyDetail(s, item.id, { bodyMd: result.data.bodyMd, location: result.data.location, workMode: result.data.workMode }, ctx);
      return "done";
    }
    const result = await readCareersDetail(item.url, { fetch, now: () => ctx.now, signal });
    if (!result.ok) {
      await recordDetailFailure(s, item.id);
      return result.code === "rate_limited" ? "stop" : "done";
    }
    await applyDetail(s, item.id, result.data, ctx);
    return "done";
  } catch (error) {
    // One failing item never fails the scan.
    logFeedError(item.id, error);
    await recordDetailFailure(s, item.id);
    return "done";
  }
}
