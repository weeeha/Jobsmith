"use client";

import Link from "next/link";
import { CalendarDays, Ellipsis } from "lucide-react";

import { ToneChip } from "@/components/fit/fit-chips";
import { LocalTime } from "@/components/local-time";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { FeedRow } from "@/lib/feed/list";
import { FEED_COPY } from "@/lib/feed/messages";
import { cardChips, cardFacts } from "@/lib/feed/row-model";
import { FactChips } from "@/components/feed/fact-chips";
import type { FeedView } from "@/lib/feed/query";
import { cn } from "@/lib/utils";
import { ROW_CLASS, STRETCHED_LINK_CLASS } from "@/components/card-actions";
import { CompanyLink } from "@/components/companies/company-link";
import { CompanyLogo } from "@/components/companies/company-logo";

// The card's actions fade in on hover and on keyboard focus inside the card and keep their space,
// so the card never moves. Opacity only: a pointer reaches them by hovering the card, which shows
// them, so they need no pointer-events switch (one made Playwright's hit check see the card).
// On a touch screen they give way to the More menu.
// unslop-waive STA-12 · on a touch screen the row takes no space · the More menu holds every action
const CARD_ACTIONS =
  "opacity-0 transition-opacity duration-fast ease-standard group-hover/card:opacity-100 group-focus-within/card:opacity-100 pointer-coarse:hidden";

type RowAction = { key: string; label: string; ariaLabel: string; run?: () => void; href?: string; primary?: boolean };

// What a role offers in each view: Add to board and Dismiss while reviewing, Open job once it is
// on the board, Restore once dismissed, nothing once expired.
export function rowActions(
  item: Pick<FeedRow, "roleTitle" | "companyName" | "state" | "opportunityId">,
  view: FeedView,
  handlers: { onAdd: () => void; onDismiss: () => void; onRestore: () => void },
  jobHref: string | null,
): RowAction[] {
  const name = `${item.roleTitle} at ${item.companyName}`;
  if (view === "dismissed") return [{ key: "restore", label: FEED_COPY.restore, ariaLabel: `${FEED_COPY.restore} ${name}`, run: handlers.onRestore }];
  if (view === "expired") return [];
  if (view === "saved" || item.state === "saved") {
    return jobHref ? [{ key: "open", label: "Open job", ariaLabel: `Open job ${name}`, href: jobHref }] : [];
  }
  const actions: RowAction[] = [
    { key: "add", label: FEED_COPY.addToBoard, ariaLabel: `${FEED_COPY.addToBoard}: ${name}`, run: handlers.onAdd, primary: true },
  ];
  if (view === "review") actions.push({ key: "dismiss", label: FEED_COPY.dismiss, ariaLabel: `${FEED_COPY.dismiss} ${name}`, run: handlers.onDismiss });
  return actions;
}

// One role as a card, laid out like a job board's list (Nick, 2026-12-09: "company logo is on the
// job card"): a head with the company's 56px logo tile beside the role title and, under it, the
// company name; then the company's one-line summary, the fact and fit chips, and a footer with the
// date and the actions, which show on hover and keyboard focus (a More menu on a touch screen).
// Every card carries its company in every grouping, so a card reads on its own. The title is a
// stretched link that makes the whole card open the job panel; the company link and the actions
// sit above it as siblings, never nested.
export function ItemRow({
  item,
  view,
  openHref,
  jobHref,
  selected,
  pending,
  onAdd,
  onDismiss,
  onRestore,
}: {
  item: FeedRow;
  view: FeedView;
  openHref: string;
  /** The board job's page when this role is on the board. */
  jobHref: string | null;
  /** The role whose panel is open, or was last opened. */
  selected: boolean;
  pending: boolean;
  onAdd: (item: FeedRow) => void;
  onDismiss: (item: FeedRow) => void;
  onRestore: (item: FeedRow) => void;
}) {
  const titleId = `feed-item-${item.id}`;
  const facts = cardFacts(item);
  const chips = cardChips(item);
  const actions = rowActions(
    item,
    view,
    { onAdd: () => onAdd(item), onDismiss: () => onDismiss(item), onRestore: () => onRestore(item) },
    jobHref,
  );
  const name = `${item.roleTitle} at ${item.companyName}`;

  return (
    <li data-slot="feed-row">
      <article
        aria-labelledby={titleId}
        data-selected={selected || undefined}
        className={cn(ROW_CLASS, "flex flex-col gap-3 rounded-well bg-card p-4 shadow-lift transition duration-base ease-standard hover:shadow-lift-hover motion-safe:hover:-translate-y-px data-selected:ring-2 data-selected:ring-primary sm:p-5 spacious:gap-4 spacious:sm:p-6 dark:shadow-none dark:hover:bg-surface-secondary")}
      >
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <CompanyLogo name={item.companyName} src={item.companyLogoUrl} size="lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h3 id={titleId} className={cn("min-w-0 text-base leading-snug break-words sm:text-lg spacious:sm:text-xl", item.isNew ? "font-semibold" : "font-medium")}>
                <Link
                  href={openHref}
                  scroll={false}
                  aria-label={name}
                  className={cn(
                    STRETCHED_LINK_CLASS,
                    "rounded-sm text-foreground underline-offset-4 outline-none after:rounded-well hover:underline focus-visible:underline focus-visible:after:ring-2 focus-visible:after:ring-ring",
                  )}
                >
                  {item.roleTitle}
                </Link>
              </h3>
              {item.isNew ? <span className="font-mono text-xs text-accent-info">New</span> : null}
            </div>
            <p className="min-w-0 truncate text-sm sm:text-base">
              <CompanyLink companyId={item.companyId} name={item.companyName} className="text-foreground" />
            </p>
          </div>
        </div>
        {item.companySummary ? (
          <p data-slot="company-summary" className="line-clamp-2 min-w-0 text-sm break-words text-muted-foreground">
            {item.companySummary}
          </p>
        ) : null}
        <FactChips facts={facts}>
          {chips.map((chip) => (
            <li key={chip.key}>
              <ToneChip tone={chip.tone} data-band={chip.band}>
                {chip.text}
              </ToneChip>
            </li>
          ))}
        </FactChips>
        <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays aria-hidden="true" className="size-3.5" />
            {item.postedAt ? "Posted " : "Found "}
            <LocalTime value={item.postedAt ?? item.firstSeenAt} mode="date" />
          </span>
          {actions.length > 0 ? (
            <>
              <div
                role="group"
                aria-label={`Actions for ${name}`}
                className={cn("relative z-10 ml-auto flex flex-none items-center gap-1.5", CARD_ACTIONS)}
              >
                {actions.map((action) =>
                  action.href ? (
                    <Link key={action.key} href={action.href} aria-label={action.ariaLabel} className={buttonVariants({ variant: "outline", size: "sm" })}>
                      {action.label}
                    </Link>
                  ) : (
                    <Button
                      key={action.key}
                      type="button"
                      size="sm"
                      variant={action.primary ? "outline" : "ghost"}
                      disabled={pending}
                      aria-label={action.ariaLabel}
                      onClick={action.run}
                    >
                      {action.label}
                    </Button>
                  ),
                )}
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`More actions for ${name}`}
                      className="relative z-10 ml-auto hidden size-11 flex-none pointer-coarse:inline-flex"
                    />
                  }
                >
                  <Ellipsis aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" sideOffset={4}>
                  {actions.map((action) =>
                    action.href ? (
                      <DropdownMenuItem key={action.key} render={<Link href={action.href} />}>
                        {action.label}
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem key={action.key} disabled={pending} onClick={action.run}>
                        {action.label}
                      </DropdownMenuItem>
                    ),
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          ) : null}
        </div>
      </article>
    </li>
  );
}
