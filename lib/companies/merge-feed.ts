import type { FeedItemRow, Scoped } from "@/lib/db/scoped";
import type { FeedFacts } from "@/lib/companies/merge-plan";
import type { FeedMergePort } from "@/lib/companies/merge";
import { moveSourceToCompany, removeSource } from "@/lib/feed/sources";
import { moveItemsToCompany, moveKeptItemsToSource } from "@/lib/feed/items";

/** The two references to company that Feed's tables hold, handled here. */
export const FEED_HANDLED_REFERENCES = ["feed_source.company_id", "feed_item.company_id"] as const;

const KEPT_STATES = new Set<FeedItemRow["state"]>(["saved", "dismissed"]);

// Items that end up on the target: every item naming the source company, except, when
// both are tracked, the source source's unsettled roles and any role the target already lists.
async function itemsToMove(tx: Scoped, sourceCompanyId: string, sourceSourceId: string | null, targetSourceId: string | null): Promise<number> {
  const items = await tx.feedItem.listByCompany(sourceCompanyId);
  if (!sourceSourceId || !targetSourceId) return items.length;
  const targetIds = new Set((await tx.feedItem.listBySource(targetSourceId)).map((i) => i.externalId));
  return items.filter((i) => i.sourceId !== sourceSourceId || (KEPT_STATES.has(i.state) && !targetIds.has(i.externalId))).length;
}

export const feedMergePort: FeedMergePort = {
  async inspect(tx, sourceId, targetId): Promise<FeedFacts> {
    const [sourceSource, targetSource] = await Promise.all([tx.feedSource.getByCompanyId(sourceId), tx.feedSource.getByCompanyId(targetId)]);
    return {
      sourceHasSource: sourceSource !== null,
      targetHasSource: targetSource !== null,
      itemsToMove: await itemsToMove(tx, sourceId, sourceSource?.id ?? null, targetSource?.id ?? null),
    };
  },

  async apply(tx, plan, ids) {
    if (plan === "move_source") {
      const source = await tx.feedSource.getByCompanyId(ids.sourceId);
      if (source) await moveSourceToCompany(tx, source.id, ids.targetId);
      return { movedItems: await moveItemsToCompany(tx, ids.sourceId, ids.targetId) };
    }
    if (plan === "keep_target_source") {
      const [source, target] = await Promise.all([tx.feedSource.getByCompanyId(ids.sourceId), tx.feedSource.getByCompanyId(ids.targetId)]);
      let moved = 0;
      if (source && target) {
        moved += await moveKeptItemsToSource(tx, source.id, target.id, ids.targetId);
        await removeSource(tx, source.id);
      }
      // Items from other sources that named the source company (aggregators).
      moved += await moveItemsToCompany(tx, ids.sourceId, ids.targetId);
      return { movedItems: moved };
    }
    return { movedItems: await moveItemsToCompany(tx, ids.sourceId, ids.targetId) };
  },
};
