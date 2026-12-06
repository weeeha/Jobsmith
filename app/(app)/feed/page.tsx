import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { FeedFilters } from "@/components/feed/feed-filters";
import { FeedHeader } from "@/components/feed/feed-header";
import { FeedList } from "@/components/feed/feed-list";
import { FeedMap } from "@/components/feed/feed-map";
import { ItemPanel } from "@/components/feed/item-panel";
import { loadItemDetail } from "@/lib/feed/detail";
import { jobPosition, loadFeed } from "@/lib/feed/list";
import { feedHref, parseFeedQuery } from "@/lib/feed/query";
import { fitDeps } from "@/lib/fit/deps";

// Opening an item can score it (a model call of up to 20 seconds) in the action.
export const maxDuration = 60;

export default async function FeedPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const query = parseFeedQuery(await searchParams);
  const s = scopedFor(user.id);
  const now = new Date();
  const page = await loadFeed(s, query, now);
  const detail = query.item ? await loadItemDetail(s, query.item, { now, aiOn: fitDeps().ai !== null }) : null;

  // One readable width for the whole page, the header included (owner decision of 2026-12-01).
  return (
    <div className="page-column flex flex-col gap-4 px-4 pt-5 pb-6 md:px-6">
      <FeedHeader query={query} counts={page.counts} newCount={page.newCount} hasSources={page.hasSources} />
      {page.hasSources ? <FeedFilters query={query} sources={page.sources} threshold={page.threshold} /> : null}
      {page.map && page.hasSources ? (
        // Map layout: the map above the list on a narrow screen, beside it (and sticky) from lg.
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <FeedMap map={page.map} query={query} className="lg:sticky lg:top-4 lg:order-2 lg:min-w-0 lg:flex-1" />
          <div className="min-w-0 lg:w-104 lg:flex-none">
            <FeedList page={page} query={query} />
          </div>
        </div>
      ) : (
        <FeedList page={page} query={query} />
      )}
      {detail ? (
        <ItemPanel key={detail.item.id} detail={detail} closeHref={feedHref(query, { item: null })} position={jobPosition(page, detail.item.id)} />
      ) : null}
    </div>
  );
}
