import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { FeedFilters } from "@/components/feed/feed-filters";
import { FeedHeader } from "@/components/feed/feed-header";
import { FeedList } from "@/components/feed/feed-list";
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
    <div className="flex w-full max-w-5xl flex-col gap-4 px-4 pt-5 pb-6 md:px-6">
      <FeedHeader query={query} counts={page.counts} newCount={page.newCount} hasSources={page.hasSources} />
      {page.hasSources ? <FeedFilters query={query} sources={page.sources} threshold={page.threshold} /> : null}
      <FeedList page={page} query={query} />
      {detail ? (
        <ItemPanel key={detail.item.id} detail={detail} closeHref={feedHref(query, { item: null })} position={jobPosition(page, detail.item.id)} />
      ) : null}
    </div>
  );
}
