"use client";

import Link from "next/link";

import { LocalTime } from "@/components/local-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { FeedRow } from "@/lib/feed/list";
import { FEED_COPY } from "@/lib/feed/messages";
import { rowChips, rowFacts } from "@/lib/feed/row-model";
import type { FeedView } from "@/lib/feed/query";

// One role. The title is a link that opens the sheet; the actions are siblings of it, never
// children, so there are no nested interactive elements (axe nested-interactive).
export function ItemRow({
  item,
  view,
  openHref,
  pending,
  onAdd,
  onDismiss,
  onRestore,
}: {
  item: FeedRow;
  view: FeedView;
  openHref: string;
  pending: boolean;
  onAdd: (item: FeedRow) => void;
  onDismiss: (item: FeedRow) => void;
  onRestore: (item: FeedRow) => void;
}) {
  const facts = rowFacts(item);
  const chips = rowChips(item);
  const onBoard = view === "saved" || item.state === "saved";
  return (
    <li data-slot="feed-row" className="flex flex-col gap-2 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <Link
          href={openHref}
          scroll={false}
          className="break-words rounded-sm text-sm font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {item.roleTitle}
        </Link>
        <p className="break-words text-sm text-muted-foreground">
          {[item.companyName, ...facts].join(" · ")}
          {item.postedAt ? (
            <>
              {" · "}
              <LocalTime value={item.postedAt} />
            </>
          ) : null}
        </p>
        {chips.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5" aria-label="Notes">
            {chips.map((chip) => (
              <li key={chip}>
                <Badge variant="outline">{chip}</Badge>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {view === "dismissed" ? (
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => onRestore(item)}>
            {FEED_COPY.restore}
          </Button>
        ) : onBoard && item.opportunityId ? (
          <span className="text-sm text-muted-foreground">{FEED_COPY.onYourBoard}</span>
        ) : view === "expired" ? null : (
          <>
            <Button type="button" size="sm" disabled={pending} onClick={() => onAdd(item)}>
              {FEED_COPY.addToBoard}
            </Button>
            {view === "review" ? (
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => onDismiss(item)}>
                {FEED_COPY.dismiss}
              </Button>
            ) : null}
          </>
        )}
      </div>
    </li>
  );
}
