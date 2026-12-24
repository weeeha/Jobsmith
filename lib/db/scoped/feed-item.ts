import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import * as schema from "../schema";
import type { Db } from "../client";
import { stripScopedKeys } from "./strip";

export type FeedItemRow = typeof schema.feedItem.$inferSelect;
export type FeedItemFields = Omit<
  typeof schema.feedItem.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

export type FeedListRow = Pick<
  FeedItemRow,
  | "id"
  | "sourceId"
  | "companyId"
  | "companyName"
  | "roleTitle"
  | "location"
  | "workMode"
  | "compMin"
  | "compMax"
  | "compCurrency"
  | "postedAt"
  | "firstSeenAt"
  | "state"
  | "changedAt"
  | "fitScore"
  | "fitStatus"
  | "attribution"
  | "duplicateOfId"
  | "opportunityId"
  | "url"
  | "goneAt"
> & {
  sourceKind: string;
  sourceLabel: string | null;
  sourceUrl: string | null;
  snoozedUntil: Date | null;
  /** The board job's slug when the role was added to the board, for an Open job link. */
  opportunitySlug: string | null;
};

export type FeedAlertRow = Pick<
  FeedItemRow,
  "id" | "state" | "duplicateOfId" | "filterPass" | "notifiedAt" | "firstSeenAt" | "fitScore" | "roleTitle" | "companyName"
> & { sourceKind: string; sourceSnoozedUntil: Date | null };

export type FeedItemApplyRow = Pick<
  FeedItemRow,
  | "id"
  | "externalId"
  | "state"
  | "listingHash"
  | "bodyHash"
  | "missingScans"
  | "goneAt"
  | "opportunityId"
  | "roleTitle"
  | "location"
  | "workMode"
>;

export function feedItemQueries(db: Db, userId: string) {
  const table = schema.feedItem;
  const mine = (id: string) => and(eq(table.id, id), eq(table.userId, userId));
  return {
    async getById(id: string): Promise<FeedItemRow | null> {
      const [row] = await db.select().from(table).where(mine(id));
      return row ?? null;
    },
    async getBySourceExternal(sourceId: string, externalId: string): Promise<FeedItemRow | null> {
      const [row] = await db
        .select()
        .from(table)
        .where(and(eq(table.sourceId, sourceId), eq(table.externalId, externalId), eq(table.userId, userId)));
      return row ?? null;
    },
    async listBySource(sourceId: string): Promise<FeedItemRow[]> {
      return db
        .select()
        .from(table)
        .where(and(eq(table.sourceId, sourceId), eq(table.userId, userId)))
        .orderBy(asc(table.firstSeenAt), asc(table.id));
    },
    // What applyListing needs per item: no posting text and no fit document, so
    // 500 items stay light.
    async listBySourceForApply(sourceId: string): Promise<FeedItemApplyRow[]> {
      return db
        .select({
          id: table.id,
          externalId: table.externalId,
          state: table.state,
          listingHash: table.listingHash,
          bodyHash: table.bodyHash,
          missingScans: table.missingScans,
          goneAt: table.goneAt,
          opportunityId: table.opportunityId,
          roleTitle: table.roleTitle,
          location: table.location,
          workMode: table.workMode,
        })
        .from(table)
        .where(and(eq(table.sourceId, sourceId), eq(table.userId, userId)));
    },
    // Roles a tracking line calls matching (D6): not gone, new, seen or saved, and passing the filters.
    async countMatchingBySource(): Promise<Map<string, number>> {
      const rows = await db
        .select({ sourceId: table.sourceId, n: count() })
        .from(table)
        .where(
          and(
            eq(table.userId, userId),
            isNull(table.goneAt),
            inArray(table.state, ["new", "seen", "saved"]),
            eq(table.filterPass, true),
          ),
        )
        .groupBy(table.sourceId);
      return new Map(rows.map((r) => [r.sourceId, r.n]));
    },
    // Items that count toward the per-user cap: everything except saved.
    async countKept(): Promise<number> {
      const [row] = await db
        .select({ n: count() })
        .from(table)
        .where(and(eq(table.userId, userId), ne(table.state, "saved")));
      return row?.n ?? 0;
    },
    // A 304 answer: the listing is unchanged, so every non-expired item was seen again.
    async touchSeen(sourceId: string, now: Date): Promise<number> {
      const rows = await db
        .update(table)
        .set({ lastSeenAt: now, updatedAt: now })
        .where(and(eq(table.sourceId, sourceId), eq(table.userId, userId), ne(table.state, "expired")))
        .returning({ id: table.id });
      return rows.length;
    },
    // New items that pass the filters and have no body yet, newest first: the detail-call queue.
    async listDetailCandidates(sourceId: string, maxAttempts: number, limit: number): Promise<FeedItemRow[]> {
      return db
        .select()
        .from(table)
        .where(
          and(
            eq(table.sourceId, sourceId),
            eq(table.userId, userId),
            eq(table.state, "new"),
            eq(table.filterPass, true),
            isNull(table.bodyHash),
            isNull(table.duplicateOfId),
            lt(table.detailAttempts, maxAttempts),
          ),
        )
        .orderBy(sql`${table.postedAt} desc nulls last`, desc(table.firstSeenAt), asc(table.id))
        .limit(limit);
    },
    // Expired and dismissed items last seen before the cutoff: the retention pass deletes them.
    async listRetentionCandidates(cutoff: Date, limit: number): Promise<string[]> {
      const rows = await db
        .select({ id: table.id })
        .from(table)
        .where(and(eq(table.userId, userId), inArray(table.state, ["expired", "dismissed"]), lt(table.lastSeenAt, cutoff)))
        .orderBy(asc(table.lastSeenAt))
        .limit(limit);
      return rows.map((r) => r.id);
    },
    async deleteByIds(ids: string[]): Promise<number> {
      if (ids.length === 0) return 0;
      const rows = await db
        .delete(table)
        .where(and(eq(table.userId, userId), inArray(table.id, ids)))
        .returning({ id: table.id });
      return rows.length;
    },
    // Posting text that no longer earns its space: saved items (the job keeps its own
    // snapshot), expired items and items that miss the filters.
    async clearPostingMd(limit: number): Promise<number> {
      const rows = await db
        .select({ id: table.id })
        .from(table)
        .where(
          and(
            eq(table.userId, userId),
            isNotNull(table.postingMd),
            or(inArray(table.state, ["saved", "expired"]), eq(table.filterPass, false)),
          ),
        )
        .limit(limit);
      if (rows.length === 0) return 0;
      const cleared = await db
        .update(table)
        .set({ postingMd: null })
        .where(and(eq(table.userId, userId), inArray(table.id, rows.map((r) => r.id))))
        .returning({ id: table.id });
      return cleared.length;
    },
    // Items the scoring pass may offer: a primary, new or seen item with a body that passes the
    // filters, never scored (none), capped, or failed. Source kind rides along so the caller can
    // put tracked companies first. Light columns only; the caller filters capped and failed ones.
    async listScoringCandidates(): Promise<
      {
        id: string;
        fitStatus: FeedItemRow["fitStatus"];
        fit: unknown;
        firstSeenAt: Date;
        sourceKind: string;
      }[]
    > {
      return db
        .select({
          id: table.id,
          fitStatus: table.fitStatus,
          fit: table.fit,
          firstSeenAt: table.firstSeenAt,
          sourceKind: schema.feedSource.kind,
        })
        .from(table)
        .innerJoin(schema.feedSource, and(eq(schema.feedSource.userId, userId), eq(schema.feedSource.id, table.sourceId)))
        .where(
          and(
            eq(table.userId, userId),
            inArray(table.state, ["new", "seen"]),
            isNull(table.duplicateOfId),
            eq(table.filterPass, true),
            isNotNull(table.postingMd),
            inArray(table.fitStatus, ["none", "capped", "failed"]),
          ),
        )
        .orderBy(sql`(${schema.feedSource.kind} = 'company') desc`, desc(table.firstSeenAt), asc(table.id));
    },
    // The items that were folded under this primary (duplicate_of_id).
    async listDuplicatesOf(itemId: string): Promise<FeedItemRow[]> {
      return db
        .select()
        .from(table)
        .where(and(eq(table.userId, userId), eq(table.duplicateOfId, itemId)));
    },
    // The item and its duplicates become saved and point at the job.
    async linkToOpportunity(ids: string[], opportunityId: string, now: Date): Promise<number> {
      if (ids.length === 0) return 0;
      const rows = await db
        .update(table)
        .set({ state: "saved", opportunityId, stateChangedAt: now, updatedAt: now })
        .where(and(eq(table.userId, userId), inArray(table.id, ids)))
        .returning({ id: table.id });
      return rows.length;
    },
    // new and seen items with the columns the filters read (no posting text): refilter's input.
    async listOpen(): Promise<
      Pick<FeedItemRow, "id" | "roleTitle" | "location" | "workMode" | "compMin" | "compMax" | "compCurrency" | "filterPass" | "filterFailed">[]
    > {
      return db
        .select({
          id: table.id,
          roleTitle: table.roleTitle,
          location: table.location,
          workMode: table.workMode,
          compMin: table.compMin,
          compMax: table.compMax,
          compCurrency: table.compCurrency,
          filterPass: table.filterPass,
          filterFailed: table.filterFailed,
        })
        .from(table)
        .where(and(eq(table.userId, userId), inArray(table.state, ["new", "seen"])));
    },
    // Moves items from one of `from` to `to` in one write; returns the ids that moved.
    async transition(ids: string[], from: readonly FeedItemRow["state"][], to: FeedItemRow["state"], now: Date): Promise<string[]> {
      if (ids.length === 0) return [];
      const rows = await db
        .update(table)
        .set({ state: to, stateChangedAt: now, updatedAt: now })
        .where(and(eq(table.userId, userId), inArray(table.id, ids), inArray(table.state, [...from])))
        .returning({ id: table.id });
      return rows.map((r) => r.id);
    },
    // New items of one company or one source, ids only.
    async listNewIds(group: { companyId: string } | { sourceId: string } | null): Promise<string[]> {
      const filter =
        group === null
          ? undefined
          : "companyId" in group
            ? eq(table.companyId, group.companyId)
            : eq(table.sourceId, group.sourceId);
      const rows = await db
        .select({ id: table.id })
        .from(table)
        .where(and(eq(table.userId, userId), eq(table.state, "new"), filter));
      return rows.map((r) => r.id);
    },
    // Several items, the same values: refilter's writer.
    async updateFilterResult(id: string, pass: boolean, failed: string[]): Promise<void> {
      await db
        .update(table)
        .set({ filterPass: pass, filterFailed: failed, updatedAt: new Date() })
        .where(and(eq(table.userId, userId), eq(table.id, id)));
    },
    // The light rows a Feed view reads: no posting text, no fit document, plus the source's own
    // columns for grouping and snooze. Duplicates are included; the loader folds them.
    async listForFeed(states: readonly FeedItemRow["state"][]): Promise<FeedListRow[]> {
      return db
        .select({
          id: table.id,
          sourceId: table.sourceId,
          companyId: table.companyId,
          companyName: table.companyName,
          roleTitle: table.roleTitle,
          location: table.location,
          workMode: table.workMode,
          compMin: table.compMin,
          compMax: table.compMax,
          compCurrency: table.compCurrency,
          postedAt: table.postedAt,
          firstSeenAt: table.firstSeenAt,
          state: table.state,
          changedAt: table.changedAt,
          fitScore: table.fitScore,
          fitStatus: table.fitStatus,
          attribution: table.attribution,
          duplicateOfId: table.duplicateOfId,
          opportunityId: table.opportunityId,
          url: table.url,
          goneAt: table.goneAt,
          sourceKind: schema.feedSource.kind,
          sourceLabel: schema.feedSource.label,
          sourceUrl: schema.feedSource.url,
          snoozedUntil: schema.feedSource.snoozedUntil,
          opportunitySlug: schema.opportunity.slug,
        })
        .from(table)
        .innerJoin(schema.feedSource, and(eq(schema.feedSource.userId, userId), eq(schema.feedSource.id, table.sourceId)))
        .leftJoin(schema.opportunity, and(eq(schema.opportunity.userId, userId), eq(schema.opportunity.id, table.opportunityId)))
        .where(and(eq(table.userId, userId), inArray(table.state, [...states])));
    },
    // Everything the user owns in this table, for the export.
    async listAll(): Promise<FeedItemRow[]> {
      return db.select().from(table).where(eq(table.userId, userId)).orderBy(asc(table.firstSeenAt), asc(table.id));
    },
    // Newest first by first_seen_at, primary items only: what the bridge and the MCP tool list.
    async listForBridge(
      states: readonly FeedItemRow["state"][] | null,
      limit: number,
    ): Promise<
      Pick<
        FeedItemRow,
        "id" | "companyName" | "roleTitle" | "location" | "workMode" | "fitScore" | "state" | "firstSeenAt" | "url"
      >[]
    > {
      return db
        .select({
          id: table.id,
          companyName: table.companyName,
          roleTitle: table.roleTitle,
          location: table.location,
          workMode: table.workMode,
          fitScore: table.fitScore,
          state: table.state,
          firstSeenAt: table.firstSeenAt,
          url: table.url,
        })
        .from(table)
        .where(
          and(
            eq(table.userId, userId),
            isNull(table.duplicateOfId),
            states === null ? undefined : inArray(table.state, [...states]),
          ),
        )
        .orderBy(desc(table.firstSeenAt), asc(table.id))
        .limit(limit);
    },
    // New primary items not yet alerted, first seen after `since`: the in-app batch's candidates
    // (the rule itself is lib/notify/rules.ts). Best score first, then newest.
    async listAlertCandidates(since: Date): Promise<FeedAlertRow[]> {
      return db
        .select({
          id: table.id,
          state: table.state,
          duplicateOfId: table.duplicateOfId,
          filterPass: table.filterPass,
          notifiedAt: table.notifiedAt,
          firstSeenAt: table.firstSeenAt,
          fitScore: table.fitScore,
          roleTitle: table.roleTitle,
          companyName: table.companyName,
          sourceKind: schema.feedSource.kind,
          sourceSnoozedUntil: schema.feedSource.snoozedUntil,
        })
        .from(table)
        .innerJoin(schema.feedSource, and(eq(schema.feedSource.userId, userId), eq(schema.feedSource.id, table.sourceId)))
        .where(
          and(
            eq(table.userId, userId),
            eq(table.state, "new"),
            isNull(table.duplicateOfId),
            isNull(table.notifiedAt),
            gt(table.firstSeenAt, since),
          ),
        )
        .orderBy(sql`${table.fitScore} desc nulls last`, desc(table.firstSeenAt), asc(table.id));
    },
    // The items that joined an alert batch: never alerted twice.
    async markNotified(ids: string[], now: Date): Promise<number> {
      if (ids.length === 0) return 0;
      const rows = await db
        .update(table)
        .set({ notifiedAt: now, updatedAt: now })
        .where(and(eq(table.userId, userId), inArray(table.id, ids), isNull(table.notifiedAt)))
        .returning({ id: table.id });
      return rows.length;
    },
    // The columns a digest line needs for these ids (the caller keeps the ones still open).
    async getManyByIds(
      ids: string[],
    ): Promise<Pick<FeedItemRow, "id" | "roleTitle" | "companyName" | "location" | "fitScore" | "state" | "duplicateOfId" | "firstSeenAt">[]> {
      if (ids.length === 0) return [];
      return db
        .select({
          id: table.id,
          roleTitle: table.roleTitle,
          companyName: table.companyName,
          location: table.location,
          fitScore: table.fitScore,
          state: table.state,
          duplicateOfId: table.duplicateOfId,
          firstSeenAt: table.firstSeenAt,
        })
        .from(table)
        .where(and(eq(table.userId, userId), inArray(table.id, ids)))
        .orderBy(sql`${table.fitScore} desc nulls last`, desc(table.firstSeenAt), asc(table.id));
    },
    // Every item that names a company, duplicates included, newest first.
    async listByCompany(companyId: string): Promise<FeedItemRow[]> {
      return db
        .select()
        .from(schema.feedItem)
        .where(and(eq(schema.feedItem.userId, userId), eq(schema.feedItem.companyId, companyId)))
        .orderBy(desc(schema.feedItem.firstSeenAt), desc(schema.feedItem.id));
    },
    async reassignCompany(fromCompanyId: string, toCompanyId: string): Promise<number> {
      const rows = await db
        .update(schema.feedItem)
        .set({ companyId: toCompanyId, updatedAt: new Date() })
        .where(and(eq(schema.feedItem.userId, userId), eq(schema.feedItem.companyId, fromCompanyId)))
        .returning({ id: schema.feedItem.id });
      return rows.length;
    },
    async insert(values: FeedItemFields): Promise<FeedItemRow> {
      const fields = stripScopedKeys(values) as Record<string, unknown>;
      delete fields.id;
      const [row] = await db
        .insert(table)
        .values({ ...(fields as FeedItemFields), userId })
        .returning();
      return row;
    },
    async update(id: string, values: Partial<FeedItemFields>, now: Date = new Date()): Promise<FeedItemRow | null> {
      const fields = stripScopedKeys(values) as Record<string, unknown>;
      delete fields.id;
      if (Object.keys(fields).length === 0) return this.getById(id);
      const [row] = await db
        .update(table)
        .set({ ...fields, updatedAt: now })
        .where(mine(id))
        .returning();
      return row ?? null;
    },
    // Milestone 19: the live primary from another source with this dedupe hash, earliest first,
    // with its source kind so a tracked-company item can take over from an aggregator.
    async findPrimaryByHash(
      hash: string,
      excludeSourceId: string,
    ): Promise<(FeedItemRow & { sourceKind: string }) | null> {
      const [row] = await db
        .select({ item: table, sourceKind: schema.feedSource.kind })
        .from(table)
        .innerJoin(schema.feedSource, and(eq(schema.feedSource.userId, userId), eq(schema.feedSource.id, table.sourceId)))
        .where(
          and(
            eq(table.userId, userId),
            eq(table.dedupeHash, hash),
            ne(table.sourceId, excludeSourceId),
            isNull(table.duplicateOfId),
            ne(table.state, "expired"),
          ),
        )
        .orderBy(sql`(${schema.feedSource.kind} = 'company') desc`, asc(table.firstSeenAt), asc(table.id))
        .limit(1);
      return row ? { ...row.item, sourceKind: row.sourceKind } : null;
    },
    async repointDuplicates(fromId: string, toId: string): Promise<number> {
      const rows = await db
        .update(table)
        .set({ duplicateOfId: toId, updatedAt: new Date() })
        .where(and(eq(table.userId, userId), eq(table.duplicateOfId, fromId)))
        .returning({ id: table.id });
      return rows.length;
    },
    // New and seen items of a feed or preset source first seen before the cutoff become expired.
    async expireOlderThan(sourceId: string, cutoff: Date, now: Date): Promise<string[]> {
      const rows = await db
        .update(table)
        .set({ state: "expired", stateChangedAt: now, updatedAt: now })
        .where(
          and(
            eq(table.userId, userId),
            eq(table.sourceId, sourceId),
            inArray(table.state, ["new", "seen"]),
            lt(table.firstSeenAt, cutoff),
          ),
        )
        .returning({ id: table.id, duplicateOfId: table.duplicateOfId });
      return rows.filter((r) => r.duplicateOfId === null).map((r) => r.id);
    },
    async deleteBySourceStates(sourceId: string, states: readonly FeedItemRow["state"][]): Promise<number> {
      if (states.length === 0) return 0;
      const rows = await db
        .delete(table)
        .where(and(eq(table.sourceId, sourceId), eq(table.userId, userId), inArray(table.state, [...states])))
        .returning({ id: table.id });
      return rows.length;
    },
  };
}
