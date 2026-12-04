import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { FeedFilters } from "@/components/feed/feed-filters";
import { ItemSheet } from "@/components/feed/item-sheet";
import { FeedList } from "@/components/feed/feed-list";
import { loadItemDetail } from "@/lib/feed/detail";
import { loadFeed } from "@/lib/feed/list";
import { FEED_COPY } from "@/lib/feed/messages";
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

  return (
    <div className="flex flex-col gap-4 px-4 pt-5 pb-6 md:px-6">
      <h1 className="text-xl leading-7 font-semibold">{FEED_COPY.heading}</h1>
      {page.hasSources ? <FeedFilters query={query} sources={page.sources} threshold={page.threshold} /> : null}
      <FeedList page={page} query={query} />
      {detail ? <ItemSheet key={detail.item.id} detail={detail} closeHref={feedHref(query, { item: null })} /> : null}
    </div>
  );
}
