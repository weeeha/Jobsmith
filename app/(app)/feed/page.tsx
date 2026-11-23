import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { FeedFilters } from "@/components/feed/feed-filters";
import { FeedList } from "@/components/feed/feed-list";
import { loadFeed } from "@/lib/feed/list";
import { FEED_COPY } from "@/lib/feed/messages";
import { parseFeedQuery } from "@/lib/feed/query";

// Opening an item can score it (a model call of up to 20 seconds) in the action.
export const maxDuration = 60;

export default async function FeedPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const query = parseFeedQuery(await searchParams);
  const page = await loadFeed(scopedFor(user.id), query, new Date());

  return (
    <div className="flex flex-col gap-4 p-6">
      <h1 className="text-lg font-semibold">{FEED_COPY.heading}</h1>
      {page.hasSources ? <FeedFilters query={query} sources={page.sources} threshold={page.threshold} /> : null}
      <FeedList page={page} query={query} />
    </div>
  );
}
