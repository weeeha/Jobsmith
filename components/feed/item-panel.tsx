"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Building2, CalendarDays, Ellipsis, ExternalLink, FileText, MapPin, X } from "lucide-react";
import { toast } from "sonner";

import { addToBoardAction, dismissAction, openItemAction, scoreThisJobAction } from "@/app/(app)/feed/actions";
import { CopyButton } from "@/components/copy-button";
import { FitResult } from "@/components/fit/fit-result";
import { useScoringRefresh } from "@/components/fit/use-scoring-refresh";
import { DetailFrame, DetailPage } from "@/components/detail-frame";
import { DetailModeSwitcher } from "@/components/detail-mode-switcher";
import { FloatPanelBody } from "@/components/float-panel";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAnnounce } from "@/components/live-announcer";
import { LocalTime } from "@/components/local-time";
import { Button, buttonVariants } from "@/components/ui/button";
import type { ItemDetail } from "@/lib/feed/detail";
import {
  DETAIL_MODES,
  DETAIL_MODE_LABELS,
  isDetailMode,
  clearDetailScroll,
  readDetailScroll,
  saveDetailScroll,
  useDetailMode,
  type DetailMode,
} from "@/lib/feed/detail-mode";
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

/** The same list URL with another path and, optionally, the open item: `/feed?view=all` to `/feed/<id>?view=all`. */
export function detailHref(listHref: string, path: string, item: string | null = null): string {
  const url = new URL(listHref, "http://feed.local");
  url.searchParams.delete("item");
  if (item) url.searchParams.set("item", item);
  return `${path}${url.search}`;
}

// Below this content width the side column (actions, source, status) no longer fits beside the posting.
const TWO_COLUMN_MIN = 680;

/** True while the element is narrower than `min`; false until measured (and where ResizeObserver is missing). */
function useNarrowerThan(element: HTMLElement | null, min: number): boolean {
  const [narrow, setNarrow] = React.useState(false);
  React.useEffect(() => {
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setNarrow((entry?.contentRect.width ?? min) < min));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element, min]);
  return narrow;
}

// Only wide screens get a choice; below md every mode is the full-height sheet.
function wideScreen(): boolean {
  return typeof window !== "undefined" && window.innerWidth >= 768;
}

/**
 * The draft's "Feed, job open": the role over the feed as a pop-up or a side overlay (`dialog`,
 * the `?item=` URL), or on its own page in full screen (`page`, `/feed/<id>`). The header's
 * switcher moves between the three and remembers the choice for the next job. Opening it marks the
 * role seen and queues scoring when it is eligible; closing goes back to the list the URL held.
 */
export function ItemPanel({
  detail,
  closeHref,
  position,
  presentation = "dialog",
}: {
  detail: ItemDetail;
  closeHref: string;
  position: string | null;
  presentation?: "dialog" | "page";
}) {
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

  const [storedMode, setStoredMode] = useDetailMode();
  // On the full-screen page the page itself is the mode, whatever was stored.
  const mode: DetailMode = presentation === "page" ? "fullscreen" : storedMode === "fullscreen" ? "overlay" : storedMode;
  const fullHref = detailHref(closeHref, `/feed/${itemId}`);
  const panelHref = detailHref(closeHref, "/feed", itemId);
  const bodyId = `feed-job-${itemId}-body`;

  // A job opened as a panel while full screen is the remembered mode moves to its page.
  React.useEffect(() => {
    if (presentation === "dialog" && storedMode === "fullscreen" && wideScreen()) router.replace(fullHref, { scroll: false });
  }, [presentation, storedMode, fullHref, router]);

  // The panel's body scrolls inside it; the full-screen page scrolls the document.
  const scrollTop = () => (presentation === "page" ? window.scrollY : (document.getElementById(bodyId)?.scrollTop ?? 0));

  // Picks up the reading position carried over from the other URL.
  React.useEffect(() => {
    const top = readDetailScroll(itemId);
    if (top === null) return;
    if (presentation === "page") {
      window.scrollTo({ top });
      clearDetailScroll();
      return;
    }
    // The panel's portal mounts a frame or two after this effect, so wait for the body.
    let frame = 0;
    let tries = 0;
    const apply = () => {
      const body = document.getElementById(bodyId);
      if (body) {
        body.scrollTop = top;
        clearDetailScroll();
      } else if (tries++ < 20) frame = requestAnimationFrame(apply);
    };
    apply();
    return () => cancelAnimationFrame(frame);
  }, [itemId, bodyId, presentation]);

  function switchMode(next: DetailMode) {
    if (next === mode) return;
    setStoredMode(next);
    const leavesPage = presentation === "page" ? next !== "fullscreen" : next === "fullscreen";
    if (!leavesPage) return;
    saveDetailScroll(itemId, scrollTop());
    // Replace, so Back does not land on the other URL and bounce straight back here.
    router.replace(presentation === "page" ? panelHref : fullHref, { scroll: false });
  }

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
  // When the side column falls below the posting (a phone, a narrow panel), the actions move up under the title.
  const isPhone = useIsMobile();
  // The side overlay can be narrower than a phone's landscape width, so the layout follows the
  // panel's own width as well as the screen's.
  const [columns, setColumns] = React.useState<HTMLDivElement | null>(null);
  const narrowPanel = useNarrowerThan(columns, TWO_COLUMN_MIN);
  const stacked = isPhone || narrowPanel;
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

  const header = (
    <div
      data-slot="detail-header"
      className={cn(
        "flex flex-none items-center gap-1 border-b px-4 py-3",
        mode === "fullscreen" && "sticky top-0 z-10 bg-surface-panel md:rounded-t-xl",
      )}
    >
      <Button variant="ghost" size="icon" aria-label="Back to the feed" onClick={close}>
        <ArrowLeft aria-hidden="true" />
      </Button>
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{position ?? "Job"}</span>
      {/* Mode switcher, actions, close: kept at full size however narrow the title gets. */}
      <div className="flex flex-none items-center gap-1">
        {isPhone ? null : <DetailModeSwitcher value={mode} onChange={switchMode} className="me-1" />}
        <a
          href={detail.originalUrl}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          {FEED_COPY.openOriginal}
          <ExternalLink aria-hidden="true" />
        </a>
        {isPhone ? null : (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="More for this job" />}>
              <Ellipsis aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuGroup>
                <DropdownMenuLabel>View as</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={mode} onValueChange={(value) => (isDetailMode(value) ? switchMode(value) : undefined)}>
                  {DETAIL_MODES.map((option) => (
                    <DropdownMenuRadioItem key={option} value={option}>
                      {DETAIL_MODE_LABELS[option]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={close}>Close</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <Button variant="ghost" size="icon" aria-label="Close the job" onClick={close}>
          <X aria-hidden="true" />
        </Button>
      </div>
    </div>
  );

  const body = (
      <FloatPanelBody id={bodyId} label="Job details" className={mode === "fullscreen" ? "md:px-8" : undefined}>
        <div ref={setColumns} className={cn("flex gap-x-8 gap-y-6", stacked ? "flex-col" : "flex-row items-start")}>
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

            {stacked ? actionBlock : null}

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

          <div className={cn("flex min-w-0 flex-col gap-4", !stacked && "w-56 flex-none")}>
            {stacked ? null : actionBlock}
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
  );

  if (mode === "fullscreen") {
    return (
      <DetailPage labelledBy={titleId} pageTitle={FEED_COPY.heading}>
        {header}
        {body}
      </DetailPage>
    );
  }
  // Full screen is remembered: show nothing here while the router moves to the job's page.
  if (storedMode === "fullscreen" && !isPhone) return null;
  return (
    <DetailFrame mode={mode} phone={isPhone} onClose={close} labelledBy={titleId}>
      {header}
      {body}
    </DetailFrame>
  );
}
