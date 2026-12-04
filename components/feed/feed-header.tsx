"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { markAllSeenAction } from "@/app/(app)/feed/actions";
import { useAnnounce } from "@/components/live-announcer";
import { DetailTabs } from "@/components/super-ai/detail-tabs";
import { Button } from "@/components/ui/button";
import { FEED_COPY, VIEW_LABELS } from "@/lib/feed/messages";
import { feedHref, FEED_VIEWS, type FeedQuery, type FeedView } from "@/lib/feed/query";

export function newLine(newCount: number): string {
  return newCount === 0 ? "All caught up." : `${newCount} new ${newCount === 1 ? "role" : "roles"} to review.`;
}

// The Feed's title, how many roles are new, Mark all seen, and the view tabs with their counts.
export function FeedHeader({
  query,
  counts,
  newCount,
  hasSources,
}: {
  query: FeedQuery;
  counts: Record<FeedView, number>;
  newCount: number;
  hasSources: boolean;
}) {
  const router = useRouter();
  const announce = useAnnounce();
  const [pending, startTransition] = React.useTransition();

  return (
    <div className="flex flex-col gap-2">
      <header className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <div className="min-w-48 flex-1">
          <h1 className="text-xl leading-7 font-semibold">{FEED_COPY.heading}</h1>
          {hasSources ? <p className="mt-0.5 text-sm text-muted-foreground">{newLine(newCount)}</p> : null}
        </div>
        {hasSources && newCount > 0 ? (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await markAllSeenAction();
                announce(result.message);
                router.refresh();
              })
            }
          >
            Mark all seen
          </Button>
        ) : null}
      </header>
      {hasSources ? (
        <DetailTabs
          ariaLabel="Feed views"
          items={FEED_VIEWS.map((view) => ({ id: view, label: VIEW_LABELS[view], count: counts[view] }))}
          activeId={query.view}
          onSelect={(view) => router.push(feedHref(query, { view: view as FeedView, cursor: 0, item: null }), { scroll: false })}
          className="overflow-x-auto overflow-y-hidden"
        />
      ) : null}
    </div>
  );
}
