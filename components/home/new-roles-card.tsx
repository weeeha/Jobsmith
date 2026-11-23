"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { addToBoardAction, dismissAction, restoreAction } from "@/app/(app)/feed/actions";
import { useAnnounce } from "@/components/live-announcer";
import { LocalTime } from "@/components/local-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { NewRoleRow, NewRolesCard } from "@/lib/attention/new-roles";
import { FEED_COPY } from "@/lib/feed/messages";
import { rowFacts } from "@/lib/feed/row-model";

export function NewRolesCardView({ card }: { card: NewRolesCard }) {
  const router = useRouter();
  const announce = useAnnounce();
  const [pending, startTransition] = React.useTransition();
  const [gone, setGone] = React.useState<Set<string>>(new Set());
  const hide = (id: string, on: boolean) =>
    setGone((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  function add(item: NewRoleRow) {
    startTransition(async () => {
      const result = await addToBoardAction(item.id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      hide(item.id, true);
      announce(result.message);
      toast(result.message, { action: { label: FEED_COPY.openIt, onClick: () => router.push(`/jobs/${result.data.slug}`) } });
      router.refresh();
    });
  }

  function dismiss(item: NewRoleRow) {
    startTransition(async () => {
      hide(item.id, true);
      const result = await dismissAction(item.id);
      if (!result.ok) {
        hide(item.id, false);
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
                hide(item.id, false);
                announce(undone.message);
                router.refresh();
              }
            });
          },
        },
      });
      router.refresh();
    });
  }

  const items = card.items.filter((item) => !gone.has(item.id));
  const remaining = Math.max(0, card.total - (card.items.length - items.length));
  return (
    <section aria-labelledby="home-new-roles" className="mt-6 rounded-xl bg-card p-4 text-sm ring-1 ring-foreground/10">
      <h2 id="home-new-roles" className="font-medium text-foreground">
        New roles
      </h2>
      {items.length === 0 ? (
        <p className="mt-3 text-muted-foreground">
          {card.lastCheck ? (
            <>
              Last checked <LocalTime value={card.lastCheck} mode="datetime" />.
            </>
          ) : (
            "Not checked yet."
          )}
        </p>
      ) : (
        <>
          <ul className="mt-3 flex flex-col divide-y divide-border">
            {items.map((item) => (
              <li key={item.id} className="flex flex-col gap-2 py-3 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-col gap-1">
                  <Link
                    href={`/feed?item=${item.id}`}
                    className="break-words rounded-sm font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {item.roleTitle}
                  </Link>
                  <p className="break-words text-muted-foreground">{[item.companyName, ...rowFacts(item)].join(" · ")}</p>
                  {item.bandWords && item.fitScore !== null ? <Badge variant="outline">{`${item.bandWords}, ${item.fitScore}`}</Badge> : null}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button type="button" size="sm" disabled={pending} onClick={() => add(item)}>
                    {FEED_COPY.addToBoard}
                  </Button>
                  <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => dismiss(item)}>
                    {FEED_COPY.dismiss}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3">
            <Link href="/feed" className="font-medium text-foreground underline underline-offset-2">
              {`See all ${remaining} new on Feed`}
            </Link>
          </p>
        </>
      )}
    </section>
  );
}
