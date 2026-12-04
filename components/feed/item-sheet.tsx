"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { openItemAction, scoreThisJobAction } from "@/app/(app)/feed/actions";
import { FitResult } from "@/components/fit/fit-result";
import { useScoringRefresh } from "@/components/fit/use-scoring-refresh";
import { LocalTime } from "@/components/local-time";
import { Markdown } from "@/components/markdown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { ItemDetail } from "@/lib/feed/detail";
import { FEED_COPY } from "@/lib/feed/messages";
import { rowFacts } from "@/lib/feed/row-model";
import { FILTER_OUTCOME_WORDS, FILTER_ROW_LABELS, filterDetail } from "@/lib/fit/messages";

export function ItemSheet({ detail, closeHref }: { detail: ItemDetail; closeHref: string }) {
  const router = useRouter();
  const [scoring, startTransition] = React.useTransition();
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const itemId = detail.item.id;

  // Opening marks the item seen and queues scoring when it is eligible; once per item.
  React.useEffect(() => {
    let live = true;
    void openItemAction(itemId).then((result) => {
      if (live && result.ok) router.refresh();
    });
    return () => {
      live = false;
    };
  }, [itemId, router]);

  useScoringRefresh(detail.fit.view === "scoring");

  function scoreIt() {
    startTransition(async () => {
      const result = await scoreThisJobAction(itemId);
      if (!result.ok) toast.error(result.message);
      else if (result.data.status === "failed") toast.error(FEED_COPY.scoreFailed);
      router.refresh();
    });
  }

  const facts = rowFacts(detail.item);
  const fit = detail.fit;
  return (
    <Sheet open onOpenChange={(open) => (open ? undefined : router.push(closeHref, { scroll: false }))}>
      <SheetContent side="right" className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-xl" initialFocus={headingRef}>
        <SheetHeader>
          <SheetTitle ref={headingRef} tabIndex={-1} className="break-words">
            {detail.item.roleTitle}
          </SheetTitle>
          <SheetDescription className="break-words">
            {[detail.item.companyName, ...facts].join(" · ")}
            {detail.item.postedAt ? (
              <>
                {" · "}
                <LocalTime value={detail.item.postedAt} />
              </>
            ) : null}
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-5 px-4 pb-6 text-sm">
          {detail.onBoard ? (
            <p className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{FEED_COPY.onYourBoard}</Badge>
              <Link href={`/jobs/${detail.onBoard.slug}`} className="underline underline-offset-2">
                {FEED_COPY.openIt}
              </Link>
            </p>
          ) : null}
          {detail.closedDuplicate ? (
            <p className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">{FEED_COPY.hadBefore}</Badge>
              <Link href={`/jobs/${detail.closedDuplicate.slug}`} className="underline underline-offset-2">
                {FEED_COPY.openIt}
              </Link>
            </p>
          ) : null}

          {/* FitResult is its own region named "Fit"; wrapping it in another would repeat the
              landmark (axe landmark-unique), so only the unscored state needs this section. */}
          {fit.view === "scored" && fit.fit && fit.band ? (
            <FitResult fit={fit.fit} band={fit.band} hardFilters={detail.hardFilters} level={3} />
          ) : (
            <section aria-labelledby={`${itemId}-fit`} className="flex flex-col gap-2">
              <h3 id={`${itemId}-fit`} className="sr-only">
                Fit
              </h3>
              <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
                {fit.message ? <p role="status" className="text-muted-foreground">{fit.message}</p> : null}
                {fit.canScore ? (
                  <div>
                    <Button type="button" variant="outline" size="sm" disabled={scoring} onClick={scoreIt}>
                      {scoring ? FEED_COPY.scoring : FEED_COPY.scoreThisJob}
                    </Button>
                  </div>
                ) : null}
              </div>
            </section>
          )}

          <section aria-labelledby={`${itemId}-filters`} className="flex flex-col gap-2">
            <h3 id={`${itemId}-filters`} className="font-medium text-foreground">
              Your filters
            </h3>
            <ul className="flex flex-col gap-1.5">
              {detail.hardFilters.checks.map((check) => (
                <li key={check.filter} className="break-words">
                  <span className="font-medium text-foreground">{FILTER_ROW_LABELS[check.filter]}</span>{" "}
                  <span className="text-muted-foreground">
                    {FILTER_OUTCOME_WORDS[check.outcome]}. {filterDetail(check)}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby={`${itemId}-posting`} className="flex flex-col gap-2">
            <h3 id={`${itemId}-posting`} className="font-medium text-foreground">
              Posting
            </h3>
            {detail.bodyMd ? <Markdown source={detail.bodyMd} headingBase={4} /> : <p className="text-muted-foreground">{FEED_COPY.noBody}</p>}
          </section>

          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
            <span className="break-words">
              Source: {detail.sourceLabel}
              {detail.attribution ? ` (via ${detail.attribution})` : ""}
            </span>
            <a href={detail.originalUrl} target="_blank" rel="noopener noreferrer nofollow" className="font-medium text-foreground underline underline-offset-2">
              {FEED_COPY.openOriginal}
            </a>
          </p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
