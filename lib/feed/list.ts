import { companyLogoUrl } from "@/lib/companies/logo-url";
import type { Scoped } from "@/lib/db/scoped";
import type { FeedListRow } from "@/lib/db/scoped/feed-item";
import { fitBand, FIT_BAND_WORDS, type FitBand } from "@/lib/fit/bands";
import type { HardFilter } from "@/lib/fit/hard-filters";
import { loadFitProfile } from "@/lib/fit/profile";
import { placeKey, rolePlace, type RolePlace } from "@/lib/geo/places";
import type { WorkMode } from "@/lib/pipeline/values";
import { itemFilter } from "./filter";
import type { FeedQuery, FeedView } from "./query";

export const FEED_PAGE_SIZE = 200;

export type FeedRow = {
  id: string;
  sourceId: string;
  companyId: string | null;
  sourceKind: string;
  companyName: string;
  /** The company's uploaded logo; null when it has none or the role has no company row. */
  companyLogoUrl: string | null;
  /** The company row's own facts, as the user or the demo typed them; null when not set. */
  companySize: string | null;
  companyIndustry: string | null;
  companySummary: string | null;
  roleTitle: string;
  location: string | null;
  workMode: WorkMode | null;
  compMin: number | null;
  compMax: number | null;
  compCurrency: string | null;
  postedAt: Date | null;
  firstSeenAt: Date;
  state: FeedListRow["state"];
  isNew: boolean;
  changed: boolean;
  fitScore: number | null;
  fitStatus: FeedListRow["fitStatus"];
  band: FitBand | null;
  bandWords: string | null;
  // Recomputed from the current preferences, not read from the stored result.
  misses: HardFilter[];
  attribution: string | null;
  alsoOn: number;
  opportunityId: string | null;
  opportunitySlug: string | null;
  url: string;
  /** Where the role sits on the map: a city key, "remote" or "elsewhere". */
  place: string;
};

export type FeedGroup = {
  key: string;
  kind: "company" | "source";
  label: string;
  companyId: string | null;
  /** A company group's logo; null for a source group or a company without one. */
  logoUrl: string | null;
  sourceId: string | null;
  snoozedUntil: Date | null;
  items: FeedRow[];
};

/** A pin on the Feed's map: one city and how many roles in the current view sit there. */
export type FeedPin = { key: string; name: string; lat: number; lng: number; count: number };

export type FeedMapModel = {
  pins: FeedPin[];
  /** Remote roles, which have no office to pin. */
  remote: number;
  /** Roles whose location names no city the map knows, or none at all. */
  unmapped: number;
};

export type FeedSourceOption = { id: string; label: string; kind: string; companyId: string | null };

export type FeedPage = {
  groups: FeedGroup[];
  sources: FeedSourceOption[];
  /** How many roles each view holds under the current filters, for the view tabs. */
  counts: Record<FeedView, number>;
  /** Roles not yet opened in the To review view, under the current filters. */
  newCount: number;
  total: number;
  /** Offset of the first shown role in the whole list (the cursor this page started from). */
  start: number;
  shown: number;
  nextCursor: number | null;
  threshold: number;
  hasSources: boolean;
  /** The map's pins and trays for the current view and filters; null in the list layout. */
  map: FeedMapModel | null;
};

const VIEW_STATES: Record<FeedView, readonly FeedListRow["state"][]> = {
  review: ["new", "seen"],
  saved: ["saved"],
  dismissed: ["dismissed"],
  expired: ["expired"],
};

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

function sourceLabel(row: { label: string | null; url: string | null; companyName: string | null }): string {
  return row.label ?? row.companyName ?? hostOf(row.url) ?? "Source";
}

const newest = (row: FeedRow) => (row.postedAt ?? row.firstSeenAt).getTime();
// Scored first (higher first), then newest first.
function byBestThenNewest(a: FeedRow, b: FeedRow): number {
  if (a.fitScore !== null && b.fitScore !== null && a.fitScore !== b.fitScore) return b.fitScore - a.fitScore;
  if ((a.fitScore === null) !== (b.fitScore === null)) return a.fitScore === null ? 1 : -1;
  return newest(b) - newest(a) || a.id.localeCompare(b.id);
}

export async function loadFeed(s: Scoped, query: FeedQuery, now: Date): Promise<FeedPage> {
  const { preferences } = await loadFitProfile(s);
  const threshold = preferences.scoreThreshold;
  const sources = await s.feedSource.list();
  const companyRows = await s.company.list();
  const companies = new Map(companyRows.map((c) => [c.id, c.name]));
  const logos = new Map(companyRows.map((c) => [c.id, companyLogoUrl(c)]));
  const facts = new Map(companyRows.map((c) => [c.id, { size: c.size, industry: c.industry, summary: c.summary }]));
  const options: FeedSourceOption[] = sources.map((src) => ({
    id: src.id,
    kind: src.kind,
    companyId: src.companyId,
    label: sourceLabel({ label: src.label, url: src.url, companyName: src.companyId ? (companies.get(src.companyId) ?? null) : null }),
  }));

  // Every view's rows in one read, so each view tab can show its count under the same filters.
  const all = await s.feedItem.listForFeed(Object.values(VIEW_STATES).flat());
  const twins = new Map<string, number>();
  for (const row of all) if (row.duplicateOfId) twins.set(row.duplicateOfId, (twins.get(row.duplicateOfId) ?? 0) + 1);

  const needle = query.q.toLowerCase();
  const counts: Record<FeedView, number> = { review: 0, saved: 0, dismissed: 0, expired: 0 };
  let newCount = 0;
  const rows: { row: FeedRow; source: FeedListRow }[] = [];
  const places: RolePlace[] = [];
  for (const item of all) {
    if (item.duplicateOfId !== null) continue;
    const view = (Object.keys(VIEW_STATES) as FeedView[]).find((v) => VIEW_STATES[v].includes(item.state));
    if (!view) continue;
    const check = itemFilter(item, preferences);
    if (view === "review" && query.misses === "hide" && !check.pass) continue;
    if (query.sources.length > 0 && !query.sources.includes(item.sourceId)) continue;
    if (query.modes.length > 0 && (item.workMode === null || !query.modes.includes(item.workMode))) continue;
    if (needle !== "" && !`${item.roleTitle} ${item.companyName}`.toLowerCase().includes(needle)) continue;
    if (query.min === "40" && !(item.fitScore !== null && item.fitScore >= 40)) continue;
    if (query.min === "threshold" && !(item.fitScore !== null && item.fitScore >= threshold)) continue;
    counts[view] += 1;
    if (item.state === "new") newCount += 1;
    if (view !== query.view) continue;
    // The map counts every role in the view; a chosen pin then narrows the list to its roles.
    const place = rolePlace(item);
    const key = placeKey(place);
    places.push(place);
    if (query.place !== null && key !== query.place) continue;
    const company = item.companyId ? facts.get(item.companyId) : undefined;
    const band = item.fitScore === null ? null : fitBand(item.fitScore, threshold);
    rows.push({
      source: item,
      row: {
        id: item.id,
        sourceId: item.sourceId,
        companyId: item.companyId,
        sourceKind: item.sourceKind,
        companyName: item.companyName,
        companyLogoUrl: item.companyId ? (logos.get(item.companyId) ?? null) : null,
        companySize: company?.size ?? null,
        companyIndustry: company?.industry ?? null,
        companySummary: company?.summary ?? null,
        roleTitle: item.roleTitle,
        location: item.location,
        workMode: item.workMode,
        compMin: item.compMin,
        compMax: item.compMax,
        compCurrency: item.compCurrency,
        postedAt: item.postedAt,
        firstSeenAt: item.firstSeenAt,
        state: item.state,
        isNew: item.state === "new",
        changed: item.changedAt !== null,
        fitScore: item.fitScore,
        fitStatus: item.fitStatus,
        band,
        bandWords: band ? FIT_BAND_WORDS[band] : null,
        misses: check.failed,
        attribution: item.attribution,
        alsoOn: twins.get(item.id) ?? 0,
        opportunityId: item.opportunityId,
        opportunitySlug: item.opportunitySlug,
        url: item.url,
        place: key,
      },
    });
  }

  // Group, then order groups by their best item and the items inside each group.
  const groups = new Map<string, FeedGroup>();
  for (const { row, source } of rows) {
    const byCompany = query.group === "company";
    const key = byCompany ? `c:${row.companyId ?? row.companyName.toLowerCase()}` : `s:${row.sourceId}`;
    let group = groups.get(key);
    if (!group) {
      const option = options.find((o) => o.id === row.sourceId);
      group = {
        key,
        kind: query.group,
        label: byCompany ? row.companyName : (option?.label ?? "Source"),
        companyId: byCompany ? row.companyId : (option?.companyId ?? null),
        logoUrl: byCompany ? row.companyLogoUrl : null,
        sourceId: byCompany ? null : row.sourceId,
        snoozedUntil: source.snoozedUntil && source.snoozedUntil.getTime() > now.getTime() ? source.snoozedUntil : null,
        items: [],
      };
      groups.set(key, group);
    }
    group.items.push(row);
  }
  const ordered = [...groups.values()];
  for (const group of ordered) group.items.sort(byBestThenNewest);
  ordered.sort((a, b) => byBestThenNewest(a.items[0], b.items[0]) || a.label.localeCompare(b.label));

  // The cursor is an offset into the flattened list; the slice is regrouped in order.
  const flat = ordered.flatMap((g) => g.items.map((item) => ({ g, item })));
  const total = flat.length;
  const slice = flat.slice(query.cursor, query.cursor + FEED_PAGE_SIZE);
  const pageGroups: FeedGroup[] = [];
  for (const { g, item } of slice) {
    let current = pageGroups[pageGroups.length - 1];
    if (!current || current.key !== g.key) {
      current = { ...g, items: [] };
      pageGroups.push(current);
    }
    current.items.push(item);
  }
  const end = query.cursor + slice.length;
  return {
    groups: pageGroups,
    sources: options,
    counts,
    newCount,
    total,
    start: query.cursor,
    shown: slice.length,
    nextCursor: end < total ? end : null,
    threshold,
    hasSources: sources.length > 0,
    map: query.layout === "map" ? mapModel(places) : null,
  };
}

// Pins by city, most roles first, then by name; remote and unmapped roles are counted apart.
export function mapModel(places: readonly RolePlace[]): FeedMapModel {
  const pins = new Map<string, FeedPin>();
  let remote = 0;
  let unmapped = 0;
  for (const place of places) {
    if (place.kind === "remote") remote += 1;
    else if (place.kind === "unmapped") unmapped += 1;
    else {
      const { key, name, lat, lng } = place.city;
      const pin = pins.get(key) ?? { key, name, lat, lng, count: 0 };
      pin.count += 1;
      pins.set(key, pin);
    }
  }
  return { pins: [...pins.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)), remote, unmapped };
}

// "Job 2 of 7": where the open role sits in the list as shown, or null when the filters hide it.
// `start` is the page's offset, so the 21st role on page 2 reads "Job 21", not "Job 1".
export function jobPosition(page: Pick<FeedPage, "groups" | "total"> & { start?: number }, itemId: string): string | null {
  const ids = page.groups.flatMap((g) => g.items.map((i) => i.id));
  const index = ids.indexOf(itemId);
  return index === -1 ? null : `Job ${(page.start ?? 0) + index + 1} of ${page.total}`;
}
