"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { List, Map as MapIcon } from "lucide-react";

import { markAllSeenAction } from "@/app/(app)/feed/actions";
import { useAnnounce } from "@/components/live-announcer";
import { DetailTabs } from "@/components/super-ai/detail-tabs";
import { Button, buttonVariants } from "@/components/ui/button";
import { FEED_COPY, VIEW_LABELS } from "@/lib/feed/messages";
import { feedHref, FEED_VIEWS, type FeedLayout, type FeedQuery, type FeedView } from "@/lib/feed/query";
import { cn } from "@/lib/utils";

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
        <Link href="/feed/sources" className={buttonVariants({ variant: "outline" })}>
          Sources
        </Link>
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
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <DetailTabs
            variant="boxed"
            ariaLabel="Feed views"
            items={FEED_VIEWS.map((view) => ({ id: view, label: VIEW_LABELS[view], count: counts[view] }))}
            activeId={query.view}
            onSelect={(view) => router.push(feedHref(query, { view: view as FeedView, cursor: 0, item: null, place: null }), { scroll: false })}
            className="overflow-x-auto overflow-y-hidden"
          />
          <LayoutSwitch query={query} />
        </div>
      ) : null}
    </div>
  );
}

const LAYOUTS: { id: FeedLayout; label: string; Icon: typeof List }[] = [
  { id: "list", label: "List", Icon: List },
  { id: "map", label: "Map", Icon: MapIcon },
];

// List or Map: two links, so each layout has its own address and the browser's Back returns to it.
function LayoutSwitch({ query }: { query: FeedQuery }) {
  return (
    <nav aria-label="Feed layout" className="ms-auto inline-flex gap-0.5 rounded-lg bg-surface-fill p-0.75">
      {LAYOUTS.map(({ id, label, Icon }) => {
        const current = query.layout === id;
        return (
          <Link
            key={id}
            href={feedHref(query, { layout: id, cursor: 0, place: null })}
            scroll={false}
            aria-current={current ? "page" : undefined}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition duration-fast ease-standard motion-safe:active:translate-y-px outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
              current ? "bg-card text-foreground shadow-lift dark:bg-surface-tertiary dark:shadow-none" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon aria-hidden="true" className="size-4" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
