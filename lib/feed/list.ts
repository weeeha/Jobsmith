import type { Scoped } from "@/lib/db/scoped";
import type { FeedListRow } from "@/lib/db/scoped/feed-item";
import { fitBand, FIT_BAND_WORDS, type FitBand } from "@/lib/fit/bands";
import type { HardFilter } from "@/lib/fit/hard-filters";
import { loadFitProfile } from "@/lib/fit/profile";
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
  roleTitle: string;
  location: string | null;
  workMode: WorkMode | null;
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
  url: string;
};

export type FeedGroup = {
  key: string;
  kind: "company" | "source";
  label: string;
  companyId: string | null;
  sourceId: string | null;
  snoozedUntil: Date | null;
  items: FeedRow[];
};

export type FeedSourceOption = { id: string; label: string; kind: string; companyId: string | null };

export type FeedPage = {
  groups: FeedGroup[];
  sources: FeedSourceOption[];
  total: number;
  shown: number;
  nextCursor: number | null;
  threshold: number;
  hasSources: boolean;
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
  const companies = new Map((await s.company.list()).map((c) => [c.id, c.name]));
  const options: FeedSourceOption[] = sources.map((src) => ({
    id: src.id,
    kind: src.kind,
    companyId: src.companyId,
    label: sourceLabel({ label: src.label, url: src.url, companyName: src.companyId ? (companies.get(src.companyId) ?? null) : null }),
  }));

  const raw = await s.feedItem.listForFeed(VIEW_STATES[query.view]);
  const twins = new Map<string, number>();
  for (const row of raw) if (row.duplicateOfId) twins.set(row.duplicateOfId, (twins.get(row.duplicateOfId) ?? 0) + 1);

  const needle = query.q.toLowerCase();
  const rows: { row: FeedRow; source: FeedListRow }[] = [];
  for (const item of raw) {
    if (item.duplicateOfId !== null) continue;
    const check = itemFilter(item, preferences);
    if (query.view === "review" && query.misses === "hide" && !check.pass) continue;
    if (query.sources.length > 0 && !query.sources.includes(item.sourceId)) continue;
    if (query.modes.length > 0 && (item.workMode === null || !query.modes.includes(item.workMode))) continue;
    if (needle !== "" && !`${item.roleTitle} ${item.companyName}`.toLowerCase().includes(needle)) continue;
    if (query.min === "40" && !(item.fitScore !== null && item.fitScore >= 40)) continue;
    if (query.min === "threshold" && !(item.fitScore !== null && item.fitScore >= threshold)) continue;
    const band = item.fitScore === null ? null : fitBand(item.fitScore, threshold);
    rows.push({
      source: item,
      row: {
        id: item.id,
        sourceId: item.sourceId,
        companyId: item.companyId,
        sourceKind: item.sourceKind,
        companyName: item.companyName,
        roleTitle: item.roleTitle,
        location: item.location,
        workMode: item.workMode,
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
        url: item.url,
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
    total,
    shown: slice.length,
    nextCursor: end < total ? end : null,
    threshold,
    hasSources: sources.length > 0,
  };
}
