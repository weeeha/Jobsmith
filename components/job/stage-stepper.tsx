"use client";

import * as React from "react";
import { Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { StageDetailSheet } from "@/components/job/stage-detail-sheet";
import { EditStagesDialog } from "@/components/job/edit-stages-dialog";
import { LocalTime } from "@/components/local-time";
import { STAGE_STATUS_WORDS } from "@/lib/pipeline/labels";
import { cn } from "@/lib/utils";
import type { StageControls } from "@/lib/pipeline/stage-controls";
import type { StageKind } from "@/lib/pipeline/kinds";
import type { StageVocabulary } from "@/lib/packs/vocabulary";
import type { OpportunityStatus, StageStatus, StageFormat } from "@/lib/pipeline/values";

type StepperStage = {
  id: string;
  kind: StageKind;
  label: string;
  status: StageStatus;
  scheduledAt: Date | null;
  completedAt: Date | null;
  format: StageFormat | null;
  outcomeMd: string | null;
};

interface StageStepperProps {
  opportunity: { id: string; roleTitle: string; status: OpportunityStatus; slug?: string };
  companyName: string;
  stages: StepperStage[];
  currentStageId: string;
  controls: Record<string, StageControls>;
  vocabulary: StageVocabulary;
}


export function StageStepper({ opportunity, companyName, stages, currentStageId, controls, vocabulary }: StageStepperProps) {
  const [openStageId, setOpenStageId] = React.useState<string | null>(null);
  const [editStagesOpen, setEditStagesOpen] = React.useState(false);
  const isClosed = opportunity.status === "closed";
  const openStage = stages.find((stage) => stage.id === openStageId) ?? null;
  const [previewId, setPreviewId] = React.useState<string | null>(null);
  const [allOpen, setAllOpen] = React.useState(false);

  const currentIndex = Math.max(0, stages.findIndex((stage) => stage.id === currentStageId));
  // The status line follows the hovered or focused segment and falls back to
  // the current stage.
  const shownIndex = previewId ? Math.max(0, stages.findIndex((stage) => stage.id === previewId)) : currentIndex;
  const shown = stages[shownIndex];
  const shownWord = shown ? (shown.id === currentStageId ? "current" : STAGE_STATUS_WORDS[shown.status]) : "";
  const shownDate = shown ? (shown.status === "done" ? shown.completedAt : shown.scheduledAt) : null;
  const listId = React.useId();

  return (
    <div className="flex flex-col gap-2">
      {/* One strip of joined chevrons, the name inside each (look-and-feel
          draft v10). The seven segments share the width and never scroll; a
          long name wraps at spaces to two lines. Each segment is a button
          that opens the stage sheet; the button stays a rectangle so its
          focus outline is not clipped, and the inner shape is the chevron.
          Done is a check and medium weight, current is filled and semibold,
          upcoming pale and regular, skipped struck through: never colour
          alone. On a phone only the current stage shows.
          unslop-waive STA-6 · in dark the done (#333) and upcoming (#2a2a2a)
          fills are close · done carries a check and medium weight, skipped a
          strike-through, current the primary fill and semibold, and every
          segment's accessible name states its status */}
      <nav aria-label="Stages" className="w-full min-w-0">
        <ol className="flex w-full overflow-hidden rounded-well border bg-card p-1">
          {stages.map((stage, index) => {
            const isCurrent = stage.id === currentStageId;
            const statusWord = isCurrent ? "current" : STAGE_STATUS_WORDS[stage.status];
            const first = index === 0;
            const last = index === stages.length - 1;
            return (
              <li
                key={stage.id}
                className={cn(
                  "flex min-w-0 flex-1 basis-0",
                  !first && "-ms-1.5",
                  isCurrent ? "max-sm:ms-0" : "max-sm:hidden",
                )}
              >
                <button
                  type="button"
                  aria-current={isCurrent ? "step" : undefined}
                  aria-label={`${stage.label}, ${statusWord}`}
                  onClick={() => setOpenStageId(stage.id)}
                  onMouseEnter={() => setPreviewId(stage.id)}
                  onMouseLeave={() => setPreviewId(null)}
                  onFocus={() => setPreviewId(stage.id)}
                  onBlur={() => setPreviewId(null)}
                  className="group/seg flex min-w-0 flex-1 rounded-md focus-visible:relative focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span
                    className={cn(
                      "chevron flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1 text-center text-sm leading-4 break-keep hyphens-none transition-colors duration-fast ease-standard",
                      first && "chevron-first",
                      last && "chevron-last",
                      "max-sm:chevron-none",
                      isCurrent
                        ? "bg-primary font-semibold text-primary-foreground"
                        : stage.status === "done"
                          ? "bg-surface-tertiary font-medium text-foreground group-hover/seg:bg-border-hover"
                          : cn(
                              "bg-surface-secondary text-muted-foreground group-hover/seg:bg-border-hover group-hover/seg:text-foreground",
                              stage.status === "skipped" && "line-through",
                            ),
                    )}
                  >
                    {!isCurrent && stage.status === "done" ? <Check aria-hidden className="size-3.5 shrink-0" /> : null}
                    <span className="min-w-0">{stage.label}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* The status line: the hovered, focused or current stage in words,
          then its date and position, then the actions. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {shown ? (
          <>
            <strong className="font-medium text-foreground">{shown.label}</strong>
            <span>{shownWord.charAt(0).toUpperCase() + shownWord.slice(1)}</span>
            {shownDate ? <LocalTime value={shownDate} mode={shown.status === "done" ? "date" : "datetime"} /> : null}
            <span>
              Stage {shownIndex + 1} of {stages.length}
            </span>
          </>
        ) : null}
        <span className="ms-auto flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="sm:hidden"
            aria-expanded={allOpen}
            aria-controls={listId}
            onClick={() => setAllOpen((open) => !open)}
          >
            All stages
          </Button>
          <Button type="button" variant="ghost" size="sm" disabled={isClosed} onClick={() => setEditStagesOpen(true)}>
            Edit stages
          </Button>
        </span>
      </div>

      {/* Every stage on a phone, opened by All stages: 44px rows, the
          current one filled. Each row opens the same stage sheet. */}
      {allOpen ? (
        <ul id={listId} className="flex flex-col gap-0.5 rounded-well border bg-card p-1 sm:hidden">
          {stages.map((stage) => {
            const isCurrent = stage.id === currentStageId;
            const word = isCurrent ? "current" : STAGE_STATUS_WORDS[stage.status];
            const date = stage.status === "done" ? stage.completedAt : stage.scheduledAt;
            return (
              <li key={stage.id}>
                <button
                  type="button"
                  aria-current={isCurrent ? "step" : undefined}
                  onClick={() => setOpenStageId(stage.id)}
                  className={cn(
                    "flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-sm transition-colors duration-fast focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    isCurrent ? "bg-primary font-semibold text-primary-foreground" : "hover:bg-surface-hover",
                    !isCurrent && stage.status === "skipped" && "line-through",
                  )}
                >
                  <span className="min-w-0 break-words">{stage.label}</span>
                  <span className={cn("shrink-0 text-xs", isCurrent ? "text-primary-foreground" : "text-muted-foreground")}>
                    {date ? <LocalTime value={date} mode={stage.status === "done" ? "date" : "datetime"} /> : word}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      <StageDetailSheet
        open={openStage !== null}
        onOpenChange={(next) => {
          if (!next) setOpenStageId(null);
        }}
        opportunity={opportunity}
        companyName={companyName}
        stage={
          openStage ?? {
            id: "",
            label: "",
            kind: stages[0]?.kind ?? "saved",
            scheduledAt: null,
            format: null,
            outcomeMd: null,
          }
        }
        isCurrent={openStage !== null && openStage.id === currentStageId}
        vocabulary={vocabulary}
      />
      <EditStagesDialog
        open={editStagesOpen}
        onOpenChange={setEditStagesOpen}
        opportunity={opportunity}
        stages={stages}
        controls={controls}
        vocabulary={vocabulary}
      />
    </div>
  );
}
