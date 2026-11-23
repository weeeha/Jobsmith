"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  addToBoardAction,
  dismissAction,
  loadMoreAction,
  markAllSeenAction,
  markGroupSeenAction,
  restoreAction,
  snoozeSourceAction,
  stopTrackingFromFeedAction,
} from "@/app/(app)/feed/actions";
import { useAnnounce } from "@/components/live-announcer";
import { LocalTime } from "@/components/local-time";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/super-ai/empty-state";
import { GroupMenu } from "@/components/feed/group-menu";
import { ItemRow } from "@/components/feed/item-row";
import type { FeedGroup, FeedPage, FeedRow } from "@/lib/feed/list";
import { FEED_COPY, groupAnnouncement } from "@/lib/feed/messages";
import { feedHref, type FeedQuery } from "@/lib/feed/query";

// Merges a later page into the groups already shown; a group that was split across pages keeps one header.
export function mergeGroups(current: FeedGroup[], next: FeedGroup[]): FeedGroup[] {
  const merged = current.map((g) => ({ ...g, items: [...g.items] }));
  for (const group of next) {
    const existing = merged.find((g) => g.key === group.key);
    if (existing) existing.items.push(...group.items.filter((i) => !existing.items.some((e) => e.id === i.id)));
    else merged.push({ ...group, items: [...group.items] });
  }
  return merged;
}

export function FeedList({ page, query }: { page: FeedPage; query: FeedQuery }) {
  const router = useRouter();
  const announce = useAnnounce();
  const [pending, startTransition] = React.useTransition();
  const [groups, setGroups] = React.useState(page.groups);
  const [cursor, setCursor] = React.useState(page.nextCursor);
  const [removed, setRemoved] = React.useState<Set<string>>(new Set());

  // A fresh page from the server (a filter, a refresh) replaces what the client had. This is the
  // "adjust state while rendering" pattern, not an effect, so there is no extra render pass.
  const [seenPage, setSeenPage] = React.useState(page);
  if (seenPage !== page) {
    setSeenPage(page);
    setGroups(page.groups);
    setCursor(page.nextCursor);
    setRemoved(new Set());
  }

  const hide = (id: string) => setRemoved((prev) => new Set(prev).add(id));
  const unhide = (id: string) =>
    setRemoved((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  const openHref = (item: FeedRow) => feedHref(query, { item: item.id, cursor: 0 });

  function restore(item: FeedRow) {
    startTransition(async () => {
      const result = await restoreAction(item.id);
      if (result.ok) {
        hide(item.id);
        announce(result.message);
        router.refresh();
      } else toast.error(result.message);
    });
  }

  function dismiss(item: FeedRow) {
    startTransition(async () => {
      hide(item.id);
      const result = await dismissAction(item.id);
      if (!result.ok) {
        unhide(item.id);
        toast.error(result.message);
        return;
      }
      announce(result.message);
      toast(result.message, {
        action: {
          label: FEED_COPY.undo,
          onClick: () => {
            void restoreAction(item.id).then((undone) => {
              if (undone.ok) {
                unhide(item.id);
                announce(undone.message);
                router.refresh();
              } else toast.error(undone.message);
            });
          },
        },
      });
      router.refresh();
    });
  }

  function add(item: FeedRow) {
    startTransition(async () => {
      const result = await addToBoardAction(item.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      hide(item.id);
      announce(result.message);
      toast(result.message, {
        action: { label: FEED_COPY.openIt, onClick: () => router.push(`/jobs/${result.data.slug}`) },
      });
      router.refresh();
    });
  }

  function groupAction(group: FeedGroup, kind: "seen" | "stop") {
    startTransition(async () => {
      if (kind === "seen") {
        const target = group.kind === "company" && group.companyId ? { companyId: group.companyId } : { sourceId: group.sourceId ?? group.items[0].sourceId };
        const result = await markGroupSeenAction(target);
        announce(result.message);
      } else if (group.companyId) {
        const result = await stopTrackingFromFeedAction(group.companyId);
        announce(result.message);
      }
      router.refresh();
    });
  }

  function snooze(group: FeedGroup, days: number) {
    startTransition(async () => {
      const result = await snoozeSourceAction(group.sourceId ?? group.items[0].sourceId, days);
      announce(result.message);
      router.refresh();
    });
  }

  function showMore() {
    if (cursor === null) return;
    startTransition(async () => {
      const next = await loadMoreAction(feedHref(query, { cursor, item: null }).split("?")[1] ?? "");
      if (!next) {
        toast.error(FEED_COPY.somethingWrong);
        return;
      }
      setGroups((prev) => mergeGroups(prev, next.groups));
      setCursor(next.nextCursor);
    });
  }

  if (!page.hasSources) {
    return (
      <EmptyState
        size="page"
        title={FEED_COPY.empty}
        action={
          <Link href="/companies" className="text-sm font-medium text-foreground underline underline-offset-2">
            {FEED_COPY.emptyLink}
          </Link>
        }
      />
    );
  }

  const visible = groups
    .map((g) => ({ ...g, items: g.items.filter((i) => !removed.has(i.id)) }))
    .filter((g) => g.items.length > 0);

  if (visible.length === 0) return <p className="px-1 text-sm text-muted-foreground">{FEED_COPY.nothingHere}</p>;

  return (
    <div data-slot="feed-list" className="flex flex-col gap-4">
      {query.view === "review" ? (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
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
        </div>
      ) : null}
      <div className="overflow-hidden rounded-lg border border-border bg-background">
        {visible.map((group) => (
          <section key={group.key} aria-label={groupAnnouncement(group.label, group.items.length)}>
            <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-border bg-muted/60 px-4 py-1.5 text-xs font-medium text-foreground">
              <h2 className="min-w-0 break-words">
                {group.label} <span className="tabular-nums opacity-70">{group.items.length}</span>
                {group.snoozedUntil ? (
                  <span className="ml-2 font-normal">
                    Snoozed until <LocalTime value={group.snoozedUntil} />
                  </span>
                ) : null}
              </h2>
              {query.view === "review" ? (
                <GroupMenu
                  label={group.label}
                  canSnooze
                  canStop={group.kind === "company" && group.companyId !== null}
                  onSnooze={(days) => snooze(group, days)}
                  onMarkSeen={() => groupAction(group, "seen")}
                  onStop={() => groupAction(group, "stop")}
                />
              ) : null}
            </header>
            <ul>
              {group.items.map((item) => (
                <ItemRow
                  key={item.id}
                  item={item}
                  view={query.view}
                  openHref={openHref(item)}
                  pending={pending}
                  onAdd={add}
                  onDismiss={dismiss}
                  onRestore={restore}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
      {cursor !== null ? (
        <div className="flex justify-center">
          <Button type="button" variant="outline" disabled={pending} onClick={showMore}>
            {FEED_COPY.showMore}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
