"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, CalendarDays, ExternalLink, FileText, MapPin } from "lucide-react";
import { toast } from "sonner";

import { addToBoardAction, dismissAction, openItemAction, scoreThisJobAction } from "@/app/(app)/feed/actions";
import { CopyButton } from "@/components/copy-button";
import { FitResult } from "@/components/fit/fit-result";
import { useScoringRefresh } from "@/components/fit/use-scoring-refresh";
import { FloatPanel, FloatPanelBody, FloatPanelHeader } from "@/components/float-panel";
import { useAnnounce } from "@/components/live-announcer";
import { LocalTime } from "@/components/local-time";
import { Button, buttonVariants } from "@/components/ui/button";
import type { ItemDetail } from "@/lib/feed/detail";
import { FEED_COPY } from "@/lib/feed/messages";
import { cardFacts } from "@/lib/feed/row-model";
import { FILTER_OUTCOME_WORDS, FILTER_ROW_LABELS, filterDetail } from "@/lib/fit/messages";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { CompanyLogo } from "@/components/companies/company-logo";
import { companyHref } from "@/components/companies/company-link";
import { FactChips } from "@/components/feed/fact-chips";
import { PostingSections } from "@/components/feed/posting-sections";
import { SectionHead } from "@/components/section-head";

// A company summary longer than this starts clamped to three lines, with Show more.
const SUMMARY_FOLD_CHARS = 240;

const STATE_WORDS: Record<ItemDetail["item"]["state"], string> = {
  new: "To review",
  seen: "To review",
  saved: "On your board",
  dismissed: "Dismissed",
  expired: "Expired",
};

/**
 * The draft's "Feed, job open": the role in the floating panel over the feed. Opening it marks the
 * role seen and queues scoring when it is eligible; closing goes back to the list the URL held.
 */
export function ItemPanel({ detail, closeHref, position }: { detail: ItemDetail; closeHref: string; position: string | null }) {
  const router = useRouter();
  const announce = useAnnounce();
  const [pending, startTransition] = React.useTransition();
  const [summaryOpen, setSummaryOpen] = React.useState(false);
  const itemId = detail.item.id;
  const item = detail.item;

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

  const close = () => router.push(closeHref, { scroll: false });

  function scoreIt() {
    startTransition(async () => {
      const result = await scoreThisJobAction(itemId);
      if (!result.ok) toast.error(result.message);
      else if (result.data.status === "failed") toast.error(FEED_COPY.scoreFailed);
      router.refresh();
    });
  }

  function add() {
    startTransition(async () => {
      const result = await addToBoardAction(itemId);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      announce(result.message);
      toast(result.message, { action: { label: FEED_COPY.openIt, onClick: () => router.push(`/jobs/${result.data.slug}`) } });
      router.refresh();
    });
  }

  function dismiss() {
    startTransition(async () => {
      const result = await dismissAction(itemId);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      announce(result.message);
      close();
    });
  }

  const company = detail.company;
  const facts = cardFacts({ ...item, companySize: company?.size ?? null, companyIndustry: company?.industry ?? null });
  const fit = detail.fit;
  const summaryFolds = (company?.summary?.length ?? 0) > SUMMARY_FOLD_CHARS;
  const canAct = item.state === "new" || item.state === "seen";
  const titleId = `feed-job-${itemId}`;
  // On a phone the side column falls below the posting, so the actions move up under the title.
  const isPhone = useIsMobile();
  const actionBlock = (
    <div className="flex flex-col gap-2">
      {detail.onBoard ? (
        <Link href={`/jobs/${detail.onBoard.slug}`} className={buttonVariants({ size: "touch" })}>
          Open job page
        </Link>
      ) : canAct ? (
        <Button type="button" size="touch" disabled={pending} onClick={add}>
          {FEED_COPY.addToBoard}
        </Button>
      ) : null}
      {canAct ? (
        <Button type="button" variant="outline" size="touch" disabled={pending} onClick={dismiss}>
          {FEED_COPY.dismiss}
        </Button>
      ) : null}
      {detail.closedDuplicate ? (
        <p className="text-sm text-muted-foreground">
          {FEED_COPY.hadBefore}.{" "}
          <Link href={`/jobs/${detail.closedDuplicate.slug}`} className="font-medium text-foreground underline underline-offset-2">
            {FEED_COPY.openIt}
          </Link>
        </p>
      ) : null}
    </div>
  );

  return (
    <FloatPanel open onOpenChange={(open) => (open ? undefined : close())} labelledBy={titleId}>
      <FloatPanelHeader
        backLabel="Back to the feed"
        label={position ?? "Job"}
        closeLabel="Close the job"
        actions={
          <a
            href={detail.originalUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            {FEED_COPY.openOriginal}
            <ExternalLink aria-hidden="true" />
          </a>
        }
      />
      <FloatPanelBody id={`${titleId}-body`} label="Job details">
        <div className="flex flex-col gap-x-8 gap-y-6 md:flex-row md:items-start">
          <div className="flex min-w-0 flex-1 flex-col gap-5">
            <div className="flex items-start gap-4">
              <CompanyLogo name={item.companyName} src={detail.companyLogoUrl} size="lg" />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <h2 id={titleId} className="text-xl font-semibold break-words">
                  {item.roleTitle}
                </h2>
                <p className="text-muted-foreground">
                  {item.companyId ? (
                    <Link
                      href={companyHref(item.companyId)}
                      className="inline-flex min-h-6 items-center rounded-sm font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:underline focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {item.companyName}
                    </Link>
                  ) : (
                    <span className="font-medium text-foreground">{item.companyName}</span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <FactChips facts={facts} />
              <p className="ms-auto inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <CalendarDays aria-hidden="true" className="size-3.5" />
                {item.postedAt ? (
                  <>
                    Posted <LocalTime value={item.postedAt} mode="date" />
                  </>
                ) : (
                  "Posting date not listed"
                )}
              </p>
            </div>

            {isPhone ? actionBlock : null}

            {fit.view === "scored" && fit.fit && fit.band ? (
              // FitResult brings its own "Fit" heading and frame.
              <FitResult fit={fit.fit} band={fit.band} hardFilters={detail.hardFilters} level={3} />
            ) : (
              <section aria-labelledby={`${titleId}-fit`} className="flex flex-col gap-2">
                <h3 id={`${titleId}-fit`} className="text-base font-semibold">
                  Fit
                </h3>
                <div className="flex flex-wrap items-center gap-3">
                  {fit.message ? (
                    <p role="status" className="min-w-0 flex-1 text-muted-foreground">
                      {fit.message}
                    </p>
                  ) : null}
                  {fit.canScore ? (
                    <Button type="button" variant="outline" size="sm" disabled={pending} onClick={scoreIt}>
                      {pending ? FEED_COPY.scoring : FEED_COPY.scoreThisJob}
                    </Button>
                  ) : null}
                </div>
              </section>
            )}

            <section aria-labelledby={`${titleId}-filters`} className="flex flex-col gap-2">
              <h3 id={`${titleId}-filters`} className="text-base font-semibold">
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

            {company && (company.summary || company.size || company.industry) ? (
              <section aria-labelledby={`${titleId}-company`} className="flex flex-col gap-3">
                <SectionHead icon={Building2} tone="orange" id={`${titleId}-company`} as="h3">
                  The company
                </SectionHead>
                {company.summary ? (
                  <div className="flex flex-col items-start gap-1">
                    <p
                      id={`${titleId}-company-summary`}
                      className={cn("max-w-prose break-words", summaryFolds && !summaryOpen && "line-clamp-3")}
                    >
                      {company.summary}
                    </p>
                    {summaryFolds ? (
                      <Button
                        type="button"
                        variant="link"
                        className="h-auto px-0 py-1"
                        aria-expanded={summaryOpen}
                        aria-controls={`${titleId}-company-summary`}
                        onClick={() => setSummaryOpen((open) => !open)}
                      >
                        {summaryOpen ? "Show less" : "Show more"}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                <dl className="flex flex-col gap-1 text-sm">
                  {(
                    [
                      ["Size", company.size],
                      ["Industry", company.industry],
                    ] as const
                  ).map(([label, value]) =>
                    value ? (
                      <div key={label} className="flex gap-4">
                        <dt className="w-28 flex-none text-muted-foreground">{label}</dt>
                        <dd className="min-w-0 break-words">{value}</dd>
                      </div>
                    ) : null,
                  )}
                </dl>
              </section>
            ) : null}

            {detail.bodyMd && detail.bodyMd.trim() !== "" ? (
              <PostingSections source={detail.bodyMd} idPrefix={`${titleId}-posting`} />
            ) : (
              <section aria-labelledby={`${titleId}-posting`} className="flex flex-col gap-3">
                <SectionHead icon={FileText} tone="blue" id={`${titleId}-posting`} as="h3">
                  Posting
                </SectionHead>
                <p className="text-muted-foreground">{FEED_COPY.noBody}</p>
              </section>
            )}

            {item.location || company?.hq || item.companyId ? (
              <section aria-labelledby={`${titleId}-workplace`} className="flex flex-col gap-3">
                <SectionHead icon={MapPin} tone="green" id={`${titleId}-workplace`} as="h3">
                  The workplace
                </SectionHead>
                <dl className="flex flex-col gap-1 text-sm">
                  {(
                    [
                      ["Location", item.location],
                      ["Headquarters", company?.hq ?? null],
                    ] as const
                  ).map(([label, value]) =>
                    value ? (
                      <div key={label} className="flex gap-4">
                        <dt className="w-28 flex-none text-muted-foreground">{label}</dt>
                        <dd className="min-w-0 break-words">{value}</dd>
                      </div>
                    ) : null,
                  )}
                </dl>
                {item.companyId ? (
                  <Link
                    href={companyHref(item.companyId)}
                    className={cn(buttonVariants({ variant: "outline", size: "sm" }), "self-start")}
                  >
                    Open the company profile
                  </Link>
                ) : null}
              </section>
            ) : null}
          </div>

          <div className="flex min-w-0 flex-col gap-4 md:w-56 md:flex-none">
            {isPhone ? null : actionBlock}
            <dl className="text-sm">
              <div className="border-t py-2">
                <dt className="text-xs text-muted-foreground">Source</dt>
                <dd className="mt-0.5 break-words">
                  {detail.sourceLabel}
                  {detail.attribution ? ` (via ${detail.attribution})` : ""}
                </dd>
              </div>
              <div className="border-t py-2">
                <dt className="text-xs text-muted-foreground">First seen</dt>
                <dd className="mt-0.5">
                  <LocalTime value={item.firstSeenAt} />
                </dd>
              </div>
              <div className="border-t py-2">
                <dt className="text-xs text-muted-foreground">Status</dt>
                <dd className="mt-0.5">{STATE_WORDS[item.state]}</dd>
              </div>
            </dl>
            <div className="flex flex-col gap-1 border-t pt-2">
              <span className="text-xs text-muted-foreground">Posting link</span>
              <div className="flex min-w-0 items-center gap-1.5">
                <a
                  href={detail.originalUrl}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="min-h-6 min-w-0 flex-1 truncate font-mono text-xs leading-6 text-foreground underline-offset-2 hover:underline"
                >
                  {detail.originalUrl}
                </a>
                <CopyButton value={detail.originalUrl} label="Copy the posting link" />
              </div>
            </div>
          </div>
        </div>
      </FloatPanelBody>
    </FloatPanel>
  );
}
