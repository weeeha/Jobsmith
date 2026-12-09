"use client";

import * as React from "react";
import { toast } from "sonner";

import { closeAction, moveAction, reopenAction } from "@/app/(app)/board/actions";
import { CloseDialog } from "@/components/board/close-dialog";
import { MoveMenu } from "@/components/board/move-menu";
import { useAnnounce } from "@/components/live-announcer";
import { RowActions } from "@/components/row-actions";
import { Button } from "@/components/ui/button";
import { actionFailureMessage } from "@/lib/board/messages";
import type { ActiveRow, ClosedRow } from "@/lib/jobs/table";
import { columnFor, type StageVocabulary } from "@/lib/packs/vocabulary";
import type { ClosedReason } from "@/lib/pipeline/values";
import type { MoveTarget } from "@/lib/pipeline/rules";
import { cn } from "@/lib/utils";

// The table's last cell. It is as narrow as its actions and keeps that width
// while they are hidden (they only fade), so no column moves on hover.
const ACTIONS_CELL = "w-px px-3 py-2 text-right align-top whitespace-nowrap";

/**
 * An active row's actions: the Board card's own Move menu (every column plus
 * Close job), shown on row hover or focus. The actions revalidate the job
 * views, so the row moves or leaves the table once the server confirms.
 */
export function ActiveRowActions({ row, vocabulary }: { row: ActiveRow; vocabulary: StageVocabulary }) {
  const announce = useAnnounce();
  const [closing, setClosing] = React.useState(false);
  const job = { roleTitle: row.role, companyName: row.company };

  function move(target: MoveTarget) {
    if ("kind" in target && target.kind === row.stageKind) return;
    React.startTransition(async () => {
      try {
        const result = await moveAction(row.id, target);
        if (!result.ok) {
          toast.error(actionFailureMessage("move", job, result.code));
          return;
        }
        announce(`Moved ${row.role} at ${row.company} to ${columnFor(vocabulary, result.data.to.kind)}.`);
      } catch (error) {
        console.error("move failed", error);
        toast.error(actionFailureMessage("move", job, "unexpected"));
      }
    });
  }

  function close(reason: ClosedReason) {
    setClosing(false);
    React.startTransition(async () => {
      try {
        const result = await closeAction(row.id, reason);
        if (!result.ok) {
          toast.error(actionFailureMessage("close", job, result.code));
          return;
        }
        announce(`Closed ${row.role} at ${row.company}.`);
      } catch (error) {
        console.error("close failed", error);
        toast.error(actionFailureMessage("close", job, "unexpected"));
      }
    });
  }

  return (
    <td className={ACTIONS_CELL}>
      <RowActions label={`Actions for ${row.role} at ${row.company}`} className="justify-end">
        <MoveMenu
          card={{ ...job, stage: { kind: row.stageKind } }}
          vocabulary={vocabulary}
          onMove={move}
          onRequestClose={() => setClosing(true)}
        />
      </RowActions>
      <CloseDialog open={closing} onOpenChange={setClosing} job={closing ? job : null} onConfirm={close} />
    </td>
  );
}

/** A closed row's action: Reopen, shown on row hover or focus. */
export function ClosedRowActions({ row }: { row: ClosedRow }) {
  const announce = useAnnounce();
  const [pending, startTransition] = React.useTransition();
  const job = { roleTitle: row.role, companyName: row.company };

  function reopen() {
    startTransition(async () => {
      try {
        const result = await reopenAction(row.id);
        if (!result.ok) {
          toast.error(actionFailureMessage("reopen", job, result.code));
          return;
        }
        announce(`Reopened ${row.role} at ${row.company}.`);
      } catch (error) {
        console.error("reopen failed", error);
        toast.error(actionFailureMessage("reopen", job, "unexpected"));
      }
    });
  }

  return (
    <td className={ACTIONS_CELL}>
      <RowActions label={`Actions for ${row.role} at ${row.company}`} className="justify-end">
        <Button
          variant="outline"
          size="sm"
          className={cn("h-11 px-4 md:h-8 md:px-2.5")}
          disabled={pending}
          aria-label={`Reopen ${row.role} at ${row.company}`}
          onClick={reopen}
        >
          Reopen
        </Button>
      </RowActions>
    </td>
  );
}
