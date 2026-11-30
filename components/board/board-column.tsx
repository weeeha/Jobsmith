"use client";

import type { ReactNode } from "react";
import { useDroppable } from "@dnd-kit/core";

import { cn } from "@/lib/utils";
import { KanbanColumn } from "@/components/super-ai/kanban-column";
import type { StageKind } from "@/lib/pipeline/kinds";
import type { BoardCard } from "@/lib/db/scoped";

interface BoardColumnProps {
  kind: StageKind;
  title: string;
  cards: BoardCard[];
  children: ReactNode;
}

/**
 * The droppable wrapper for one column, plus its own empty-rail mode.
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
        "h-full shrink-0 overflow-hidden rounded-lg transition-all duration-base ease-standard focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        rail ? "w-12" : "w-64",
      )}
    >
      {count > 0 ? (
        <KanbanColumn title={title} count={count} className="h-full w-full">
          {children}
        </KanbanColumn>
      ) : (
        <section
          aria-label={`${title}, no jobs`}
          title={title}
          className="flex h-full flex-col items-center gap-2 rounded-lg border bg-muted/40 px-1 py-2"
        >
          {/* Vertical, not truncated: the rail is 48px wide, so a horizontal
              stage name was centred and clipped on both sides. */}
          <h2 className="writing-vertical whitespace-nowrap text-sm font-medium">{title}</h2>
          <span className="text-xs tabular-nums opacity-70">0</span>
        </section>
      )}
    </div>
  );
}
