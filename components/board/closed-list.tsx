"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ROW_CLASS } from "@/components/card-actions";
import { RowActions } from "@/components/row-actions";
import { CompanyLink } from "@/components/companies/company-link";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/super-ai/empty-state";
import { LocalTime } from "@/components/local-time";
import { useAnnounce } from "@/components/live-announcer";
import { reopenAction } from "@/app/(app)/board/actions";
import { actionFailureMessage } from "@/lib/board/messages";
import { focusCardButton, focusClosedViewToggle, nextFocusCandidate } from "@/lib/dom/board-focus";
import { focusWasLost } from "@/lib/dom/focus";
import { CLOSED_REASON_LABELS } from "@/lib/pipeline/labels";
import type { ClosedCard } from "@/lib/db/scoped";

interface ClosedListProps {
  cards: ClosedCard[];
}

export function ClosedList({ cards }: ClosedListProps) {
  // Reopening a row removes it from `cards` once the server confirms it (see
  // pipeline.spec.ts's own comment on this row's lack of an optimistic
  // step) - the row's Reopen button, the one thing that had focus, is gone
  // the moment that revalidated `cards` prop lands, and nothing else moves
  // focus anywhere on its own. Kept above the early return below so this
  // effect still runs on the render that empties the list, not skipped by
  // it (React requires every hook to run on every render regardless of
  // which branch a component's own JSX takes).
  const prevCardsRef = React.useRef(cards);
  React.useEffect(() => {
    const prevCards = prevCardsRef.current;
    prevCardsRef.current = cards;
    const currentIds = new Set(cards.map((c) => c.id));
    const removedIndex = prevCards.findIndex((c) => !currentIds.has(c.id));
    if (removedIndex === -1 || !focusWasLost()) return;
    const fallback = nextFocusCandidate(prevCards, prevCards[removedIndex]!.id);
    if (fallback && currentIds.has(fallback.id)) {
      focusCardButton(fallback.id);
    } else {
      focusClosedViewToggle();
    }
  }, [cards]);

  if (cards.length === 0) {
    return <EmptyState title="No closed jobs." />;
  }

  return (
    <ul className="mt-4 border-t">
      {cards.map((card) => (
        <ClosedListRow key={card.id} card={card} />
      ))}
    </ul>
  );
}

function ClosedListRow({ card }: { card: ClosedCard }) {
  const [isPending, startTransition] = React.useTransition();
  const announce = useAnnounce();

  function handleReopen() {
    startTransition(async () => {
      // See board.tsx's runMove/runClose: reopenAction can also reject
      // before returning a Result (requireUser()'s own session lookup
      // throws when the database is unreachable, confirmed by manually
      // stopping it mid-action), so this needs the same catch to avoid
      // failing silently.
      try {
        const result = await reopenAction(card.id);
        if (!result.ok) {
          toast.error(actionFailureMessage("reopen", card, result.code));
          return;
        }
        announce(`Reopened ${card.roleTitle} at ${card.companyName}.`);
      } catch (error) {
        // Logged before the toast, matching app/(auth)/setup/actions.ts's
        // precedent: there is no telemetry elsewhere in this tree, so this
        // is currently the only diagnostic trail for a genuine bug.
        console.error("reopen failed", error);
        toast.error(actionFailureMessage("reopen", card, "unexpected"));
      }
    });
  }

  return (
    <li className={cn(ROW_CLASS, "flex items-center justify-between gap-3 border-b px-2 py-3 transition-colors hover:bg-surface-hover")}>
      <div className="min-w-0">
        {/* The role opens the job (stretched over the row, so the whole row
            is the click target) and the company opens its profile, above
            that stretch. Reopen shows on hover and focus, and on touch. */}
        <p className="truncate font-medium">
          <Link
            href={`/jobs/${card.slug}`}
            aria-label={`${card.roleTitle} at ${card.companyName}`}
            className="rounded-sm outline-none after:absolute after:inset-0 focus-visible:ring-2 focus-visible:ring-ring"
          >
            {card.roleTitle}
          </Link>{" "}
          at <CompanyLink companyId={card.companyId} name={card.companyName} />
        </p>
        <p className="text-sm text-muted-foreground">
          {CLOSED_REASON_LABELS[card.closedReason]} · <LocalTime value={card.closedAt} mode="date" />
        </p>
      </div>
      <RowActions label={`Actions for ${card.roleTitle} at ${card.companyName}`}>
      <Button
        variant="outline"
        // 44px on a phone, the shared 32px from md up.
        className="h-11 px-4 md:h-8 md:px-2.5"
        data-card-id={card.id}
        disabled={isPending}
        aria-label={`Reopen ${card.roleTitle} at ${card.companyName}`}
        onClick={handleReopen}
      >
        Reopen
      </Button>
      </RowActions>
    </li>
  );
}
