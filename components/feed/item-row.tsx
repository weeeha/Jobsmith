"use client";

import Link from "next/link";
import { Ellipsis } from "lucide-react";

import { ToneChip } from "@/components/fit/fit-chips";
import { LocalTime } from "@/components/local-time";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { FeedRow } from "@/lib/feed/list";
import { FEED_COPY } from "@/lib/feed/messages";
import { cardChips, payText, rowFacts } from "@/lib/feed/row-model";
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

// One role as the draft's wide borderless card: a dot and "New" while unread, the title (a link
// that opens the job panel and stretches over the card, so the whole card is the click target),
// a meta line, the chips, and its actions on hover and keyboard focus (a More menu on a touch
// screen). The company link and the actions sit above the stretch; nothing is nested.
export function ItemRow({
  item,
  view,
  openHref,
  jobHref,
  selected,
  pending,
  showCompany = true,
  onAdd,
  onDismiss,
  onRestore,
}: {
  /** False under a group header that already names the company. */
  showCompany?: boolean;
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
  const facts = [...rowFacts(item), payText(item)].filter((f): f is string => Boolean(f));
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
        className={cn(ROW_CLASS, "flex gap-4 rounded-well bg-card px-4 py-3.5 shadow-lift transition duration-base ease-standard hover:shadow-lift-hover motion-safe:hover:-translate-y-px data-selected:ring-2 data-selected:ring-primary dark:shadow-none dark:hover:bg-surface-secondary")}
      >
        <span
          aria-hidden="true"
          className={cn("mt-2 size-2 flex-none rounded-full", item.isNew ? "bg-accent-info" : "bg-transparent")}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h3 id={titleId} className={cn("min-w-0 text-base break-words", item.isNew ? "font-semibold" : "font-medium")}>
              <Link
                href={openHref}
                scroll={false}
                aria-label={name}
                className={cn(STRETCHED_LINK_CLASS, "rounded-sm text-foreground outline-none after:rounded-well focus-visible:ring-2 focus-visible:ring-ring")}
              >
                {item.roleTitle}
              </Link>
            </h3>
            {item.isNew ? <span className="font-mono text-xs text-accent-info">New</span> : null}
          </div>
          {/* unslop-waive CPY-8 · the meta line joins short facts of one role · owner decision of
              2026-12-01: middle dots in meta lines stay */}
          {showCompany || facts.length > 0 || item.postedAt ? (
            <p className="flex min-w-0 items-center gap-1.5 text-xs leading-5 text-muted-foreground">
              {showCompany ? <CompanyLogo name={item.companyName} src={item.companyLogoUrl} size="xs" /> : null}
              <span className="min-w-0 break-words">
                {showCompany ? <CompanyLink companyId={item.companyId} name={item.companyName} className="font-medium text-foreground" /> : null}
                {facts.map((fact, index) => (showCompany || index > 0 ? ` · ${fact}` : fact)).join("")}
                {item.postedAt ? (
                  <>
                    {showCompany || facts.length > 0 ? " · Posted " : "Posted "}
                    <LocalTime value={item.postedAt} mode="date" />
                  </>
                ) : null}
              </span>
            </p>
          ) : null}
          <ul className="mt-0.5 flex flex-wrap gap-1" aria-label="Notes">
            {chips.map((chip) => (
              <li key={chip.key}>
                <ToneChip tone={chip.tone} data-band={chip.band}>
                  {chip.text}
                </ToneChip>
              </li>
            ))}
          </ul>
        </div>

        {actions.length > 0 ? (
          <>
            <div role="group" aria-label={`Actions for ${name}`} className={cn("relative z-10 flex flex-none items-start gap-1.5 self-start", CARD_ACTIONS)}>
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
                    className="relative z-10 hidden flex-none self-start pointer-coarse:inline-flex"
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
      </article>
    </li>
  );
}
