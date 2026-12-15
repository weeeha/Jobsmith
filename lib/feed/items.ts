import { createHash } from "node:crypto";
import { fail, ok, type Result } from "@/lib/result";
import type { Scoped, FeedSourceRow, FeedItemApplyRow } from "@/lib/db/scoped";
import { dedupeHash } from "@/lib/intake/dedupe";
import type { Preferences } from "@/lib/preferences/schema";
import type { WorkMode } from "@/lib/pipeline/values";
import { boardIndex } from "./dedupe";
import { itemFilter } from "./filter";
import { FEED_LIMITS, PRESET_ATTRIBUTION, isAggregatorKind, isPresetKind } from "./values";
import { companyNameKey } from "@/lib/companies/name-key";
import { listingHash, type Listing, type ListingEntry } from "./listing/types";

// The one writer of feed_item state (plan README, Global Constraints).

export type ApplyCounts = {
  newItems: number;
  changedItems: number;
  missingItems: number;
  expiredItems: number;
  filteredOut: number;
  overLimit: boolean;
};

export type ApplyContext = { now: Date; preferences: Preferences };

const POSTING_MAX = 40_000;

// Decision D8: the first 16 hex characters of sha256.
export function bodyHash(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16);
}

function facts(entry: { roleTitle: string; location: string | null; workMode: WorkMode | null; compMin: number | null; compMax: number | null; compCurrency: string | null }) {
  return {
    roleTitle: entry.roleTitle,
    location: entry.location,
    workMode: entry.workMode,
    compMin: entry.compMin,
    compMax: entry.compMax,
    compCurrency: entry.compCurrency,
  };
}

export async function applyListing(
  s: Scoped,
  source: FeedSourceRow,
  listing: Listing,
  ctx: ApplyContext,
): Promise<ApplyCounts> {
  const counts: ApplyCounts = { newItems: 0, changedItems: 0, missingItems: 0, expiredItems: 0, filteredOut: 0, overLimit: false };
  const { now, preferences } = ctx;

  return s.transaction(async (tx) => {
    // A 304: the listing is unchanged. Nothing is new, changed or missing.
    if (listing.notModified) {
      await tx.feedItem.touchSeen(source.id, now);
      return counts;
    }

    const existing = new Map<string, FeedItemApplyRow>();
    for (const row of await tx.feedItem.listBySourceForApply(source.id)) existing.set(row.externalId, row);
    const matchBoard = await boardIndex(tx);
    const aggregator = isAggregatorKind(source.kind);
    const companyFor = aggregator ? await companyIndex(tx) : () => source.companyId;
    const attribution = isPresetKind(source.kind) ? PRESET_ATTRIBUTION[source.kind] : null;
    let kept = await tx.feedItem.countKept();
    const listed = new Set<string>();

    for (const entry of listing.entries) {
      // An entry listed twice is processed once.
      if (listed.has(entry.externalId)) continue;
      listed.add(entry.externalId);
      const row = existing.get(entry.externalId);
      if (row) {
        const changed = await refreshExisting(tx, row, entry, ctx);
        if (changed) counts.changedItems += 1;
        continue;
      }

      const filter = itemFilter(facts(entry), preferences);
      const onBoard = matchBoard({
        companyName: entry.companyName,
        roleTitle: entry.roleTitle,
        location: entry.location,
        url: entry.url,
      });
      if (!onBoard) {
        if (kept >= FEED_LIMITS.itemsPerUser) {
          counts.overLimit = true;
          continue;
        }
        kept += 1;
      }
      const hash = dedupeHash({ companyName: entry.companyName, roleTitle: entry.roleTitle, location: entry.location });
      // Cross-source (spec 5.4): the same role already live from another source. A tracked
      // company's item is the primary; between aggregators the earliest stays primary.
      const twin = onBoard ? null : await tx.feedItem.findPrimaryByHash(hash, source.id);
      const takeover = twin !== null && source.kind === "company" && twin.sourceKind !== "company";
      const duplicateOf = twin !== null && !takeover ? twin : null;
      const keepBody = !onBoard && !duplicateOf && filter.pass && entry.bodyMd !== undefined;
      const inserted = await tx.feedItem.insert({
        sourceId: source.id,
        companyId: companyFor(entry.companyName),
        externalId: entry.externalId,
        url: entry.url,
        companyName: entry.companyName,
        roleTitle: entry.roleTitle,
        location: entry.location,
        workMode: entry.workMode,
        compMin: entry.compMin,
        compMax: entry.compMax,
        compCurrency: entry.compCurrency,
        postedAt: entry.postedAt,
        postingMd: keepBody ? (entry.bodyMd as string).slice(0, POSTING_MAX) : null,
        listingHash: listingHash(entry),
        bodyHash: entry.bodyMd !== undefined ? bodyHash(entry.bodyMd) : null,
        dedupeHash: hash,
        // An item already on the board is born saved, linked, never scored or alerted (spec 5.4).
        // A duplicate follows its primary's state and stays hidden under it; a takeover inherits
        // the old primary's state, job link and fit.
        state: onBoard ? "saved" : twin ? twin.state : "new",
        opportunityId: onBoard?.id ?? (twin ? twin.opportunityId : null),
        duplicateOfId: duplicateOf?.id ?? null,
        attribution,
        ...(takeover
          ? { fitStatus: twin.fitStatus, fitScore: twin.fitScore, fit: twin.fit ?? undefined, notifiedAt: twin.notifiedAt }
          : {}),
        stateChangedAt: now,
        filterPass: filter.pass,
        filterFailed: filter.failed,
        firstSeenAt: now,
        lastSeenAt: now,
      });
      if (takeover) {
        await tx.feedItem.update(twin.id, { duplicateOfId: inserted.id, postingMd: null });
        await tx.feedItem.repointDuplicates(twin.id, inserted.id);
      }
      if (!onBoard && !twin) {
        counts.newItems += 1;
        if (!filter.pass) counts.filteredOut += 1;
      }
    }

    // Missing counts only after a complete listing.
    if (listing.complete) {
      for (const row of existing.values()) {
        if (listed.has(row.externalId) || row.state === "expired") continue;
        counts.missingItems += 1;
        const missingScans = row.missingScans + 1;
        const patch: Parameters<typeof tx.feedItem.update>[1] = { missingScans };
        if (missingScans === 1 || row.goneAt === null) patch.goneAt = row.goneAt ?? now;
        // One miss is only a mark: vendors drop a role from one response now and then.
        // Only a new or seen item expires; saved and dismissed items keep their state (D5).
        if (missingScans >= 2 && (row.state === "new" || row.state === "seen")) {
          patch.state = "expired";
          patch.stateChangedAt = now;
          counts.expiredItems += 1;
        }
        await tx.feedItem.update(row.id, patch);
        if (missingScans === 2 && row.state === "saved" && row.opportunityId) {
          const job = await tx.opportunity.getById(row.opportunityId);
          if (job && job.status === "active") {
            await tx.event.insert({ opportunityId: job.id, kind: "posting_gone", occurredAt: now, meta: { itemId: row.id } });
          }
        }
      }
    }
    // Feeds and presets never count a role missing; they retire items by age instead.
    if (aggregator) counts.expiredItems += await expireByAge(tx, source.id, now);
    return counts;
  });
}

// The user's companies by name key (aliases included): an aggregator item naming one of them
// gets its company_id, so it groups and links with that company (spec 4, feed_item).
async function companyIndex(s: Scoped): Promise<(name: string) => string | null> {
  const [companies, aliases] = await Promise.all([s.company.list(), s.companyAlias.listAll()]);
  const byKey = new Map<string, string>();
  for (const c of companies) byKey.set(c.nameKey, c.id);
  for (const a of aliases) if (!byKey.has(a.nameKey)) byKey.set(a.nameKey, a.companyId);
  return (name) => byKey.get(companyNameKey(name)) ?? null;
}

// Aggregator items expire 30 days after first seen when still new or seen; saved and dismissed
// stay. When a primary expires, its earliest live duplicate becomes the primary (decision D22).
export async function expireByAge(s: Scoped, sourceId: string, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - FEED_LIMITS.aggregatorExpiryDays * 86_400_000);
  const expired = await s.feedItem.expireOlderThan(sourceId, cutoff, now);
  for (const id of expired) {
    const live = (await s.feedItem.listDuplicatesOf(id))
      .filter((d) => d.state !== "expired")
      .sort((a, b) => a.firstSeenAt.getTime() - b.firstSeenAt.getTime());
    const [next] = live;
    if (!next) continue;
    await s.feedItem.update(next.id, { duplicateOfId: null });
    await s.feedItem.repointDuplicates(id, next.id);
  }
  return expired.length;
}

// An item listed again. Returns true when the listing changed (a different hash).
async function refreshExisting(tx: Scoped, row: FeedItemApplyRow, entry: ListingEntry, ctx: ApplyContext): Promise<boolean> {
  const { now, preferences } = ctx;
  const patch: Parameters<typeof tx.feedItem.update>[1] = { lastSeenAt: now, missingScans: 0, goneAt: null };
  // A role that comes back after expiring is new again; a dismissed one stays dismissed.
  if (row.state === "expired") {
    patch.state = "new";
    patch.stateChangedAt = now;
  }
  let changed = false;
  const hash = listingHash(entry);
  if (hash !== row.listingHash) {
    changed = true;
    const filter = itemFilter(facts(entry), preferences);
    Object.assign(patch, {
      listingHash: hash,
      changedAt: now,
      roleTitle: entry.roleTitle,
      location: entry.location,
      workMode: entry.workMode,
      compMin: entry.compMin,
      compMax: entry.compMax,
      compCurrency: entry.compCurrency,
      filterPass: filter.pass,
      filterFailed: filter.failed,
    });
  }
  if (entry.bodyMd !== undefined) {
    const next = bodyHash(entry.bodyMd);
    if (row.bodyHash !== null && row.bodyHash !== next) {
      changed = true;
      patch.changedAt = now;
    }
    patch.bodyHash = next;
  }
  await tx.feedItem.update(row.id, patch);
  return changed;
}

// A detail call: the posting body, and a better location and work mode.
export async function applyDetail(
  s: Scoped,
  itemId: string,
  detail: { bodyMd: string; location: string | null; workMode: WorkMode | null },
  ctx: ApplyContext,
): Promise<void> {
  const item = await s.feedItem.getById(itemId);
  if (!item) return;
  const location = detail.location ?? item.location;
  const workMode = detail.workMode ?? item.workMode;
  const filter = itemFilter({ ...facts(item), location, workMode }, ctx.preferences);
  const next = bodyHash(detail.bodyMd);
  await s.feedItem.update(itemId, {
    postingMd: detail.bodyMd.slice(0, POSTING_MAX),
    bodyHash: next,
    detailFetchedAt: ctx.now,
    location,
    workMode,
    filterPass: filter.pass,
    filterFailed: filter.failed,
    // A first body is not a change; a different body later is.
    ...(item.bodyHash !== null && item.bodyHash !== next ? { changedAt: ctx.now } : {}),
  });
}

// A detail call that failed: the item stops trying after FEED_LIMITS.detailAttempts.
export async function recordDetailFailure(s: Scoped, itemId: string): Promise<void> {
  const item = await s.feedItem.getById(itemId);
  if (!item) return;
  await s.feedItem.update(itemId, { detailAttempts: item.detailAttempts + 1 });
}

// ---------- item actions (spec 5.3 and 5.6) ----------

const OPEN_STATES = ["new", "seen"] as const;

// Opening an item marks it seen; anything but a new item stays as it is.
export async function markSeen(s: Scoped, itemId: string, now: Date): Promise<Result<void, "not_found">> {
  const item = await s.feedItem.getById(itemId);
  if (!item) return fail("not_found", "That role is no longer in your feed.");
  if (item.state === "new") await s.feedItem.transition([itemId], ["new"], "seen", now);
  return ok(undefined);
}

export async function markAllSeen(s: Scoped, now: Date): Promise<number> {
  return (await s.feedItem.transition(await s.feedItem.listNewIds(null), ["new"], "seen", now)).length;
}

export async function markGroupSeen(
  s: Scoped,
  group: { companyId: string } | { sourceId: string },
  now: Date,
): Promise<number> {
  return (await s.feedItem.transition(await s.feedItem.listNewIds(group), ["new"], "seen", now)).length;
}

// A primary's duplicates follow it, so a hidden twin cannot come back as new.
export async function dismissItem(s: Scoped, itemId: string, now: Date): Promise<Result<void, "not_found" | "wrong_state">> {
  const item = await s.feedItem.getById(itemId);
  if (!item) return fail("not_found", "That role is no longer in your feed.");
  if (item.state !== "new" && item.state !== "seen") return fail("wrong_state", "That role cannot be dismissed now.");
  const duplicates = (await s.feedItem.listDuplicatesOf(itemId)).map((d) => d.id);
  await s.feedItem.transition([itemId, ...duplicates], OPEN_STATES, "dismissed", now);
  return ok(undefined);
}

// Undo and Restore both return a dismissed item to seen.
export async function restoreItem(s: Scoped, itemId: string, now: Date): Promise<Result<void, "not_found" | "wrong_state">> {
  const item = await s.feedItem.getById(itemId);
  if (!item) return fail("not_found", "That role is no longer in your feed.");
  if (item.state !== "dismissed") return fail("wrong_state", "That role is not dismissed.");
  const duplicates = (await s.feedItem.listDuplicatesOf(itemId)).map((d) => d.id);
  await s.feedItem.transition([itemId, ...duplicates], ["dismissed"], "seen", now);
  return ok(undefined);
}

// A company merge points every item that names the merged company at the company that stays.
export async function moveItemsToCompany(s: Scoped, fromCompanyId: string, toCompanyId: string): Promise<number> {
  return s.feedItem.reassignCompany(fromCompanyId, toCompanyId);
}

// When both merged companies are tracked, the roles the user already settled (saved or
// dismissed) move to the source that stays, unless that source already lists the same role.
export async function moveKeptItemsToSource(
  s: Scoped,
  fromSourceId: string,
  toSourceId: string,
  toCompanyId: string,
): Promise<number> {
  let moved = 0;
  for (const item of await s.feedItem.listBySource(fromSourceId)) {
    if (item.state !== "saved" && item.state !== "dismissed") continue;
    if (await s.feedItem.getBySourceExternal(toSourceId, item.externalId)) continue;
    await s.feedItem.update(item.id, { sourceId: toSourceId, companyId: toCompanyId });
    moved += 1;
  }
  return moved;
}
