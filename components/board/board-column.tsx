"use client";

import type { ReactNode } from "react";
import { useDroppable } from "@dnd-kit/core";

import { cn } from "@/lib/utils";
import { groupAccessibleName } from "@/components/super-ai/data-views-shared";
import type { StageKind } from "@/lib/pipeline/kinds";
import type { BoardCard } from "@/lib/db/scoped";

interface BoardColumnProps {
  kind: StageKind;
  title: string;
  cards: BoardCard[];
  children: ReactNode;
}

/**
 * The droppable wrapper for one column, plus its own empty-rail mode. A lane
 * is a sunken well with no border (the look-and-feel draft); the cards inside
 * it carry the border and the card shadow, so they read as raised.
 *
 * `kind` doubles as the droppable's id, which is what lets board.tsx's
 * onDragEnd read `over.id` straight back as a StageKind. The wrapper `div`,
 * not the `<section>` inside it, is the droppable and the thing that
 * widens: it stays mounted across a card count going from zero to one and
 * back, so a card being added or removed never remounts the drop target
 * mid-drag.
 */
export function BoardColumn({ kind, title, cards, children }: BoardColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: kind });
  const count = cards.length;
  const rail = count === 0 && !isOver;

  return (
    <div
      ref={setNodeRef}
      // data-column-kind, and tabIndex so it is a valid focus target either
      // way: board.tsx looks inside this exact node for a remaining card to
      // focus after a close, or falls back to focusing the node itself, once
      // closing a job leaves nothing else in this column
      // (lib/dom/board-focus.ts's focusColumnCardOrRegion). Present in both
      // branches below and read live at that moment, not decided ahead of
      // time, because the board is shared with whatever else is running
      // concurrently and this column's own contents can change before the
      // close this file started even finishes.
      data-column-kind={kind}
      tabIndex={-1}
      className={cn(
        // No width transition: a lane snaps between its 40px strip and its
        // open width (motion only on transform and opacity).
        "overflow-hidden rounded-well focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        rail ? "w-10 shrink-0" : "min-w-54 flex-1 basis-0",
      )}
    >
      {count > 0 ? (
        <section
          aria-label={groupAccessibleName(title, count)}
          className="flex h-full w-full flex-col gap-2 rounded-well bg-surface-sunken p-2"
        >
          <header className="flex h-7 items-center gap-2 px-1">
            <h2 className="min-w-0 flex-1 truncate text-sm font-medium">{title}</h2>
            <span className="text-xs font-medium tabular-nums text-muted-foreground">{count}</span>
          </header>
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">{children}</div>
        </section>
      ) : (
        <section
          aria-label={`${title}, no jobs`}
          title={title}
          className="flex h-full flex-col items-center gap-2.5 rounded-well bg-surface-sunken py-3 text-muted-foreground"
        >
          <span className="text-xs font-medium tabular-nums">0</span>
          {/* Vertical, not truncated: the strip is 40px wide, so a horizontal
              stage name was centred and clipped on both sides. */}
          <h2 className="writing-vertical whitespace-nowrap text-sm font-medium">{title}</h2>
        </section>
      )}
    </div>
  );
}
