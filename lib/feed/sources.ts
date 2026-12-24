import type { Scoped, CompanyRow } from "@/lib/db/scoped";
import { companyNameKey } from "@/lib/companies/name-key";
import { MAX_FIELD_CHARS, MAX_LINK_CHARS, isLoginWalled } from "@/lib/intake/values";
import { matchAtsBoardUrl, type AtsBoardRef } from "@/lib/intake/ats/match";
import { type Result, ok, fail } from "@/lib/result";
import {
  DEFAULT_INTERVAL_HOURS,
  FEED_LIMITS,
  PRESET_MIN_INTERVAL_HOURS,
  REMOTEOK_TAGS,
  REMOTIVE_CATEGORIES,
  SCAN_INTERVALS,
  SEARCH_COUNTRIES,
  SEARCH_DEFAULT_INTERVAL_HOURS,
  SEARCH_QUERY_MAX,
  SNOOZE_DAYS,
  TIMING,
  isPresetKind,
} from "./values";
import { validateFeedUrl } from "./listing/rss";
import type { GuardedFetch } from "@/lib/intake/fetch-guard";
import { resolveCompany } from "@/lib/companies/match";

// The only writer of company.tracked and feed_source (plan README, Global Constraints).

export type TrackInput = { companyId?: string; name?: string; link?: string };
export type TrackError = "invalid" | "login_walled" | "no_link" | "limit" | "not_found";

const VENDORS = ["greenhouse", "ashby", "lever"] as const;
const isVendor = (kind: string | null): boolean => kind !== null && (VENDORS as readonly string[]).includes(kind);

type CompanyReader =
  | { kind: "board"; ref: AtsBoardRef }
  | { kind: "page"; url: string };

// A typed link picks the reader (spec 5.1): a board or posting link of one of the three
// vendors, else any other http or https link as a careers page. LinkedIn is refused.
function readerFromLink(raw: string): Result<CompanyReader, "invalid" | "login_walled"> {
  const link = raw.trim();
  if (link.length === 0 || link.length > MAX_LINK_CHARS || !URL.canParse(link)) return fail("invalid", "invalid");
  const url = new URL(link);
  if (url.protocol !== "http:" && url.protocol !== "https:") return fail("invalid", "invalid");
  if (isLoginWalled(url)) return fail("login_walled", "login_walled");
  const ref = matchAtsBoardUrl(url.toString());
  return ok(ref ? { kind: "board", ref } : { kind: "page", url: url.toString() });
}

function companyPatch(reader: CompanyReader) {
  return reader.kind === "board"
    ? { atsKind: reader.ref.kind, atsOrg: reader.ref.org, atsRegion: reader.ref.region }
    : { atsKind: "other" as const, atsOrg: null, atsRegion: "us" as const, careersUrl: reader.url };
}

// A company can be scanned when it has a vendor board or a careers link.
function hasReader(company: CompanyRow): boolean {
  return isVendor(company.atsKind) || (company.careersUrl !== null && company.careersUrl.trim() !== "");
}

const RESET_SCAN_STATE = {
  etag: null,
  lastModified: null,
  robotsCheckedAt: null,
  robotsAllowed: null,
  health: "ok" as const,
  errorCode: null,
  consecutiveFailures: 0,
};

export async function trackCompany(
  s: Scoped,
  input: TrackInput,
  now: Date,
  maxCompanies: number,
): Promise<Result<{ companyId: string; sourceId: string }, TrackError>> {
  const link = input.link?.trim() ?? "";
  let reader: CompanyReader | null = null;
  if (link !== "") {
    const parsed = readerFromLink(link);
    if (!parsed.ok) return fail(parsed.code, parsed.code);
    reader = parsed.data;
  }

  const name = input.name?.trim().slice(0, MAX_FIELD_CHARS) ?? "";
  if (!input.companyId && (name === "" || companyNameKey(name) === "")) return fail("invalid", "invalid");

  return s.transaction(async (tx) => {
    let company: CompanyRow | null = null;
    if (input.companyId) {
      company = await tx.company.getById(input.companyId);
      if (!company) return fail("not_found", "not_found");
    } else {
      // Name key, then alias: tracking a merged company's old name tracks the merged company.
      company = (await resolveCompany(tx, name))?.company ?? null;
    }

    // A company with no link and nothing to read from cannot be scanned.
    if (reader === null && (!company || !hasReader(company))) return fail("no_link", "no_link");

    const existing = company ? await tx.feedSource.getByCompanyId(company.id) : null;
    // Re-tracking a source that is already on takes no new slot.
    if (!(existing && existing.enabled) && (await tx.feedSource.countCompanySources()) >= maxCompanies) {
      return fail("limit", "limit");
    }

    if (!company) {
      company = await tx.company.insert({ name, nameKey: companyNameKey(name), tracked: false });
    }
    const updated = await tx.company.update(company.id, { ...(reader ? companyPatch(reader) : {}), tracked: true });
    if (updated) company = updated;

    let sourceId: string;
    if (existing) {
      await tx.feedSource.update(existing.id, {
        enabled: true,
        snoozedUntil: null,
        nextScanAt: now,
        ...RESET_SCAN_STATE,
      });
      sourceId = existing.id;
    } else {
      const row = await tx.feedSource.insert({
        kind: "company",
        companyId: company.id,
        enabled: true,
        intervalHours: DEFAULT_INTERVAL_HOURS,
        nextScanAt: now,
      });
      sourceId = row.id;
    }
    return ok({ companyId: company.id, sourceId });
  });
}

// Stopping disables the source and deletes its new, seen and expired items; saved and
// dismissed items stay, so tracking again does not bring back roles the user already settled.
export async function stopTracking(s: Scoped, companyId: string): Promise<Result<{ removedItems: number }, "not_found">> {
  return s.transaction(async (tx) => {
    const company = await tx.company.getById(companyId);
    const source = company ? await tx.feedSource.getByCompanyId(company.id) : null;
    if (!company || !source) return fail("not_found", "not_found");
    await tx.feedSource.update(source.id, { enabled: false, leaseUntil: null });
    await tx.company.update(company.id, { tracked: false });
    const removedItems = await tx.feedItem.deleteBySourceStates(source.id, ["new", "seen", "expired"]);
    return ok({ removedItems });
  });
}

// A new link starts the source over: stored validators and the robots answer belong to the old
// address, and a source that was failing or unsupported gets a fresh try now.
export async function updateCompanyLink(
  s: Scoped,
  companyId: string,
  link: string,
  now: Date,
): Promise<Result<{ sourceId: string }, TrackError>> {
  const parsed = readerFromLink(link);
  if (!parsed.ok) return fail(parsed.code, parsed.code);
  return s.transaction(async (tx) => {
    const company = await tx.company.getById(companyId);
    const source = company ? await tx.feedSource.getByCompanyId(company.id) : null;
    if (!company || !source) return fail("not_found", "not_found");
    await tx.company.update(company.id, companyPatch(parsed.data));
    await tx.feedSource.update(source.id, { nextScanAt: now, ...RESET_SCAN_STATE });
    return ok({ sourceId: source.id });
  });
}

// "Check now" is spaced from the newest manual or first scan, not from scheduled ones (D7).
export async function canCheckNow(s: Scoped, sourceId: string, now: Date): Promise<boolean> {
  const last = await s.scanRun.latestStartedAt(sourceId, ["manual", "first"]);
  return last === null || now.getTime() - last.getTime() >= TIMING.checkNowSpacingMs;
}

// A careers page that wraps a vendor board: the vendor is written only when the company has
// none or `other` (an earlier vendor or a manual choice is never overwritten).
export async function recordAtsFound(s: Scoped, companyId: string, ref: AtsBoardRef): Promise<void> {
  const company = await s.company.getById(companyId);
  if (!company) return;
  if (company.atsKind !== null && company.atsKind !== "other") return;
  await s.company.update(companyId, { atsKind: ref.kind, atsOrg: ref.org, atsRegion: ref.region });
}

// ---------- snooze (spec 5.6) ----------

export async function snoozeSource(
  s: Scoped,
  sourceId: string,
  days: number,
  now: Date,
): Promise<Result<{ until: Date }, "not_found" | "invalid">> {
  if (!(SNOOZE_DAYS as readonly number[]).includes(days)) return fail("invalid", "Choose 1, 7 or 30 days.");
  const source = await s.feedSource.getById(sourceId);
  if (!source) return fail("not_found", "That source is no longer tracked.");
  const until = new Date(now.getTime() + days * 86_400_000);
  await s.feedSource.update(sourceId, { snoozedUntil: until });
  return ok({ until });
}

export async function unsnoozeSource(s: Scoped, sourceId: string): Promise<Result<void, "not_found">> {
  const source = await s.feedSource.getById(sourceId);
  if (!source) return fail("not_found", "That source is no longer tracked.");
  await s.feedSource.update(sourceId, { snoozedUntil: null });
  return ok(undefined);
}

// A company merge (lib/companies/merge-feed.ts) moves the merged company's source to the
// company that stays. Feed keeps writing its own tables: tracked follows the source.
export async function moveSourceToCompany(s: Scoped, sourceId: string, toCompanyId: string): Promise<void> {
  const source = await s.feedSource.update(sourceId, { companyId: toCompanyId });
  if (source) await s.company.update(toCompanyId, { tracked: source.enabled });
}

// Removes a source outright, with its items and scan runs (both cascade from feed_source).
// Only a company merge uses it, after the roles worth keeping have moved.
export async function removeSource(s: Scoped, sourceId: string): Promise<boolean> {
  return s.feedSource.delete(sourceId);
}

// ---------- other sources: feeds and presets (Milestone 19, spec 5.9) ----------

export type AddSourceInput = {
  kind: "rss" | "remotive" | "remoteok" | "jsearch";
  url?: string;
  label?: string;
  params?: { category?: string; tag?: string; query?: string; country?: string; remote?: boolean };
  intervalHours?: number;
};
export type AddSourceError = "invalid" | "login_walled" | "not_a_feed" | "limit" | "duplicate" | "fetch_failed" | "no_key";

const LABEL_MAX = 80;

// A feed is checked by one fetch before it is saved; a preset needs none. Presets check at most
// every 12 hours (Remotive asks for no more than a few requests a day).
export async function addSource(
  s: Scoped,
  input: AddSourceInput,
  deps: { fetch: GuardedFetch; now: Date; jsearchKey?: string | null },
): Promise<Result<{ sourceId: string }, AddSourceError>> {
  const label = input.label?.trim() ?? "";
  if (label.length > LABEL_MAX) return fail("invalid", "Keep the name under 80 characters.");
  const preset = input.kind !== "rss";
  const interval = input.intervalHours ?? (input.kind === "jsearch" ? SEARCH_DEFAULT_INTERVAL_HOURS : preset ? PRESET_MIN_INTERVAL_HOURS : DEFAULT_INTERVAL_HOURS);
  if (!(SCAN_INTERVALS as readonly number[]).includes(interval)) return fail("invalid", "Pick 3, 6, 12 or 24 hours.");
  if (preset && interval < PRESET_MIN_INTERVAL_HOURS) return fail("invalid", "Presets check at most every 12 hours.");

  let url: string | null = null;
  let params: Record<string, string> = {};
  let feedTitle: string | null = null;
  if (input.kind === "rss") {
    const raw = input.url?.trim() ?? "";
    if (raw === "" || raw.length > MAX_LINK_CHARS || !URL.canParse(raw) || !/^https?:$/.test(new URL(raw).protocol)) {
      return fail("invalid", "Enter a link that starts with http or https.");
    }
    if (isLoginWalled(new URL(raw))) return fail("login_walled", "Jobsmith cannot read LinkedIn.");
    url = new URL(raw).toString();
  } else if (input.kind === "remotive") {
    const category = input.params?.category ?? "";
    if (!(REMOTIVE_CATEGORIES as readonly string[]).includes(category)) return fail("invalid", "Pick a category from the list.");
    params = { category };
  } else if (input.kind === "jsearch") {
    if (!deps.jsearchKey) return fail("no_key", "Keyword search is not set up on this Jobsmith.");
    const query = (input.params?.query ?? "").trim().replace(/\s+/g, " ");
    if (query === "") return fail("invalid", "Enter the words to search for.");
    if (query.length > SEARCH_QUERY_MAX) return fail("invalid", `Keep the search under ${SEARCH_QUERY_MAX} characters.`);
    const country = input.params?.country ?? "";
    if (!Object.hasOwn(SEARCH_COUNTRIES, country)) return fail("invalid", "Pick a country from the list.");
    params = { query, country, ...(input.params?.remote ? { remote: "true" } : {}) };
  } else {
    const tag = input.params?.tag ?? "";
    if (!(REMOTEOK_TAGS as readonly string[]).includes(tag)) return fail("invalid", "Pick a tag from the list.");
    params = { tag };
  }

  if (await s.feedSource.findOther(input.kind, url, params)) return fail("duplicate", "You already have that source.");
  if ((await s.feedSource.countOtherSources()) >= FEED_LIMITS.otherSourcesPerUser) {
    return fail("limit", `You have ${FEED_LIMITS.otherSourcesPerUser} other sources. Delete one to add another.`);
  }

  if (url !== null) {
    const checked = await validateFeedUrl(url, { fetch: deps.fetch });
    if (!checked.ok) {
      if (checked.code === "not_a_feed") return fail("not_a_feed", "That link is not a feed.");
      if (checked.code === "login_walled") return fail("login_walled", "Jobsmith cannot read LinkedIn.");
      if (checked.code === "invalid") return fail("invalid", "Enter a link that starts with http or https.");
      return fail("fetch_failed", "Jobsmith could not open that link. Check it and try again.");
    }
    feedTitle = checked.data.title;
  }

  const row = await s.feedSource.insert({
    kind: input.kind,
    companyId: null,
    label: label !== "" ? label : feedTitle ? feedTitle.slice(0, LABEL_MAX) : null,
    url,
    params,
    enabled: true,
    intervalHours: interval,
    nextScanAt: deps.now,
  });
  return ok({ sourceId: row.id });
}

// Pause and resume. A company source keeps company.tracked in step and keeps its items
// (Stop tracking, not Pause, is what deletes them).
export async function setSourceEnabled(
  s: Scoped,
  sourceId: string,
  enabled: boolean,
  now: Date,
): Promise<Result<void, "not_found">> {
  return s.transaction(async (tx) => {
    const source = await tx.feedSource.getById(sourceId);
    if (!source) return fail("not_found", "That source is no longer there.");
    await tx.feedSource.update(sourceId, { enabled, leaseUntil: null, ...(enabled ? { nextScanAt: now } : {}) });
    if (source.companyId) await tx.company.update(source.companyId, { tracked: enabled });
    return ok(undefined);
  });
}

export async function setSourceInterval(
  s: Scoped,
  sourceId: string,
  hours: number,
): Promise<Result<void, "not_found" | "invalid">> {
  const source = await s.feedSource.getById(sourceId);
  if (!source) return fail("not_found", "That source is no longer there.");
  if (!(SCAN_INTERVALS as readonly number[]).includes(hours)) return fail("invalid", "Pick 3, 6, 12 or 24 hours.");
  if (isPresetKind(source.kind) && hours < PRESET_MIN_INTERVAL_HOURS) {
    return fail("invalid", "Presets check at most every 12 hours.");
  }
  await s.feedSource.update(sourceId, { intervalHours: hours });
  return ok(undefined);
}

// A feed or preset goes with its items and scan runs (they cascade); roles already on the board
// stay on the board. A company source is stopped, not deleted.
export async function deleteSource(s: Scoped, sourceId: string): Promise<Result<void, "not_found">> {
  const source = await s.feedSource.getById(sourceId);
  if (!source) return fail("not_found", "That source is no longer there.");
  if (source.kind === "company" && source.companyId) {
    const stopped = await stopTracking(s, source.companyId);
    return stopped.ok ? ok(undefined) : fail("not_found", "That source is no longer there.");
  }
  await s.feedSource.delete(sourceId);
  return ok(undefined);
}
