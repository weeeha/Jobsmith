"use client";

import type { KeyboardEvent } from "react";
import Link from "next/link";
import { useDraggable } from "@dnd-kit/core";

import { Badge } from "@/components/ui/badge";
import { LocalTime } from "@/components/local-time";
import { ROW_CLASS } from "@/components/card-actions";
import { RowActions } from "@/components/row-actions";
import { CompanyLink } from "@/components/companies/company-link";
import { MoveMenu } from "@/components/board/move-menu";
import { CardFitChips, hasCardFitChips } from "@/components/fit/fit-chips";
import { daysInStage } from "@/lib/board/days";
import { keyToAction } from "@/lib/board/keys";
import { cn } from "@/lib/utils";
import { labelFor, type StageVocabulary } from "@/lib/packs/vocabulary";
import type { BoardCard } from "@/lib/db/scoped";
import type { CardFit } from "@/lib/fit/board";
import type { MoveTarget } from "@/lib/pipeline/rules";

interface JobCardProps {
  card: BoardCard;
  /** Missing only for a card the server did not see yet; it then shows no fit chips. */
  fit: CardFit | undefined;
  now: Date;
  vocabulary: StageVocabulary;
  onMove: (target: MoveTarget) => void;
  onRequestClose: () => void;
  overlay?: boolean;
}

function daysLabel(days: number): string {
  if (days === 0) return "Today";
  if (days === 1) return "1 day";
  return `${days} days`;
}

export function JobCard({ card, fit, now, vocabulary, onMove, onRequestClose, overlay }: JobCardProps) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: card.id, disabled: overlay });

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // A key typed inside the open "Move to" menu reaches the DOM through a
    // portal outside this div, but React still bubbles its synthetic
    // keydown event here, so this ignores any event whose real target is
    // not inside this card.
    if (!event.currentTarget.contains(event.target as Node)) return;
    // A modifier held down means the browser or the OS owns this key
    // combination (Cmd+1 switching tabs, for example), not the board.
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    // A held key auto-repeats; only the first press should trigger a move.
    if (event.repeat) return;
    const target = event.target as HTMLElement;
    // Lets a future field inside the card (none exist yet) receive its own
    // keystrokes instead of the board's.
    if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) return;
    const action = keyToAction(event.key, vocabulary);
    if (!action) return;
    event.preventDefault();
    if (action.type === "close") onRequestClose();
    else onMove({ kind: action.kind });
  }

  const days = daysInStage(card.stage.enteredAt, now);
  const showStageLabel = card.stage.label !== labelFor(vocabulary, card.stage.kind);
  const hasChips = (fit !== undefined && hasCardFitChips(fit)) || showStageLabel || days !== null;

  return (
    <div
      ref={setNodeRef}
      data-slot="board-card"
      {...listeners}
      onKeyDown={handleKeyDown}
      className={cn(
        // Borderless, lifted off the lane by a soft shadow (dark: by the raised
        // surface step, no shadow). Hover deepens the lift without moving the
        // card; keyboard focus inside shows a 2px ring, and an open Move menu
        // marks the card selected with a 2px primary ring. The Move menu shows
        // on hover and keyboard focus (on touch it stays), so at rest the
        // card is content only.
        ROW_CLASS,
        "rounded-well bg-card px-3.5 py-3 shadow-lift transition duration-base ease-standard hover:shadow-lift-hover has-focus-visible:ring-2 has-focus-visible:ring-ring has-aria-expanded:ring-2 has-aria-expanded:ring-primary dark:shadow-none dark:hover:bg-surface-secondary",
        isDragging && "opacity-50",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        {/* Two links, never nested: the role opens the job and stretches over
            the whole card (design rule: the whole card is the click target),
            the company opens its profile and sits above that stretch, like
            the Move menu. The company line starts with the literal word "at"
            so the card still reads "<role> at <company>".
            draggable={false} on both is required: without it, starting a
            drag on a link's own text triggers the browser's native link-drag
            instead of dnd-kit's, which cancels the pointer events dnd-kit
            needs to see the gesture at all.

            Each line truncates with an ellipsis rather than wrapping (see
            board-column.tsx's shrink-0: columns hold a steady width instead
            of compressing). `title` surfaces the untruncated text as the
            browser's native tooltip on mouse hover, so a visually clipped
            title or company name is never only available by opening the
            job. */}
        <div className="min-w-0 flex-1">
          <Link
            href={`/jobs/${card.slug}`}
            draggable={false}
            data-card-id={card.id}
            aria-label={`${card.roleTitle} at ${card.companyName}`}
            title={`${card.roleTitle} at ${card.companyName}`}
            className="block truncate rounded-sm font-medium outline-none after:absolute after:inset-0 after:rounded-well focus-visible:ring-2 focus-visible:ring-ring"
          >
            {card.roleTitle}
          </Link>
          <p className="truncate text-muted-foreground" title={card.companyName}>
            at <CompanyLink companyId={card.companyId} name={card.companyName} draggable={false} />
          </p>
        </div>
        <RowActions label={`Actions for ${card.roleTitle} at ${card.companyName}`}>
          <MoveMenu card={card} vocabulary={vocabulary} onMove={onMove} onRequestClose={onRequestClose} />
        </RowActions>
      </div>
      {hasChips && (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {fit !== undefined && <CardFitChips fit={fit} />}
          {showStageLabel && <Badge variant="outline">{card.stage.label}</Badge>}
          {days !== null && <Badge variant="outline">{daysLabel(days)}</Badge>}
        </div>
      )}
      {card.nextAction !== null && (
        <p className="mt-2 text-xs text-muted-foreground">
          Next: {card.nextAction}
          {card.nextActionAt !== null ? (
            <>
              {" "}
              (<LocalTime value={card.nextActionAt} mode="date" />)
            </>
          ) : null}
        </p>
      )}
    </div>
  );
}
