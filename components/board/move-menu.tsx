"use client";

import { MoreVertical } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { columnFor, visibleKinds, type StageVocabulary } from "@/lib/packs/vocabulary";
import type { MoveTarget } from "@/lib/pipeline/rules";
import type { BoardCard } from "@/lib/db/scoped";

interface MoveMenuProps {
  card: Pick<BoardCard, "roleTitle" | "companyName"> & { stage: Pick<BoardCard["stage"], "kind"> };
  vocabulary: StageVocabulary;
  onMove: (target: MoveTarget) => void;
  onRequestClose: () => void;
  /** The card's reveal classes (card-actions.ts); an open menu keeps its trigger shown. */
  className?: string;
}

/**
 * Every card's non-drag twin for a move. Lists the pack's visible columns plus
 * "Close", and calls the exact same `onMove`/`onRequestClose` callbacks a
 * drop and the number keys call, so a drag, a keypress and this menu all
 * end up running board.tsx's one runMove/runClose implementation. This is
 * also the control the phone sheet reuses, by calling the same callbacks
 * rather than importing this component.
 */
export function MoveMenu({ card, vocabulary, onMove, onRequestClose, className }: MoveMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Move ${card.roleTitle} at ${card.companyName}`}
            className={cn("relative z-10", className, "aria-expanded:pointer-events-auto aria-expanded:opacity-100")}
          />
        }
      >
        <MoreVertical aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {visibleKinds(vocabulary).map((kind) => (
          // The card's current column is disabled rather than omitted, so
          // the "this is a no-op" fact is visible in the menu instead of
          // just silently doing nothing if chosen. runMove's own
          // same-column guard is what actually makes choosing it a no-op;
          // this is the visible half of that fix.
          <DropdownMenuItem
            key={kind}
            disabled={kind === card.stage.kind}
            onClick={() => onMove({ kind })}
          >
            {columnFor(vocabulary, kind)}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={onRequestClose}>
          Close job
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
