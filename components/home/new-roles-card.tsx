"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Ellipsis } from "lucide-react";

import { addToBoardAction, dismissAction, restoreAction } from "@/app/(app)/feed/actions";
import { CARD_ACTIONS_CLASS } from "@/components/card-actions";
import { CompanyLink } from "@/components/companies/company-link";
import { useAnnounce } from "@/components/live-announcer";
import { LocalTime } from "@/components/local-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { NewRoleRow, NewRolesCard } from "@/lib/attention/new-roles";
import { FEED_COPY } from "@/lib/feed/messages";
import { rowFacts } from "@/lib/feed/row-model";
import { cn } from "@/lib/utils";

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
    <section aria-labelledby="home-new-roles" className="mt-6 well p-4 text-sm">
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
              // The role opens it on Feed and stretches over the row; the company opens its
              // profile. Add and Dismiss show on hover and keyboard focus; on touch, a More menu.
              <li
                key={item.id}
                className="group/card relative flex flex-col gap-2 py-3 first:pt-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <Link
                    href={`/feed?item=${item.id}`}
                    className="break-words rounded-sm font-medium text-foreground underline-offset-2 outline-none after:absolute after:inset-0 hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {item.roleTitle}
                  </Link>
                  <p className="break-words text-muted-foreground">
                    <CompanyLink companyId={item.companyId} name={item.companyName} />
                    {rowFacts(item).map((fact) => ` · ${fact}`).join("")}
                  </p>
                  {item.bandWords && item.fitScore !== null ? <Badge variant="outline">{`${item.bandWords}, ${item.fitScore}`}</Badge> : null}
                </div>
                <div
                  role="group"
                  aria-label={`Actions for ${item.roleTitle} at ${item.companyName}`}
                  className={cn("relative z-10 flex shrink-0 items-center gap-2", CARD_ACTIONS_CLASS)}
                >
                  <Button type="button" size="sm" disabled={pending} onClick={() => add(item)}>
                    {FEED_COPY.addToBoard}
                  </Button>
                  <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => dismiss(item)}>
                    {FEED_COPY.dismiss}
                  </Button>
                </div>
                <div className="relative z-10 hidden pointer-coarse:flex">
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          type="button"
                          variant="outline"
                          size="touch"
                          disabled={pending}
                          aria-label={`More actions for ${item.roleTitle} at ${item.companyName}`}
                        />
                      }
                    >
                      <Ellipsis aria-hidden className="size-4" />
                      More
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      <DropdownMenuItem onClick={() => add(item)}>{FEED_COPY.addToBoard}</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => dismiss(item)}>{FEED_COPY.dismiss}</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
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
