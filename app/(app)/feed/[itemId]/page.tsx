import { notFound } from "next/navigation";

import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { ItemPanel } from "@/components/feed/item-panel";
import { loadItemDetail } from "@/lib/feed/detail";
import { jobPosition, loadFeed } from "@/lib/feed/list";
import { feedHref, parseFeedQuery } from "@/lib/feed/query";
import { fitDeps } from "@/lib/fit/deps";

// Opening an item can score it (a model call of up to 20 seconds) in the action.
export const maxDuration = 60;

/**
 * A Feed role in full screen: the same detail as the Feed's panel, filling the content area on its
 * own URL so reload and Back work. The list's filters ride along in the query, so closing returns
 * to the same list and "Job 2 of 7" counts within it.
 */
export default async function FeedItemPage(props: PageProps<"/feed/[itemId]">) {
  const user = await requireUser();
  const { itemId } = await props.params;
  const query = parseFeedQuery({ ...(await props.searchParams), item: itemId });
  if (!query.item) notFound();

  const s = scopedFor(user.id);
  const now = new Date();
  const detail = await loadItemDetail(s, query.item, { now, aiOn: fitDeps().ai !== null });
  if (!detail) notFound();
  const page = await loadFeed(s, query, now);

  return (
    <ItemPanel
      key={detail.item.id}
      detail={detail}
      closeHref={feedHref(query, { item: null })}
      position={jobPosition(page, detail.item.id)}
      presentation="page"
    />
  );
}
