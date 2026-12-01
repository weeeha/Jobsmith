"use client";

import * as React from "react";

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
  opportunity: { id: string; roleTitle: string; status: OpportunityStatus };
  companyName: string;
  stages: StepperStage[];
  currentStageId: string;
  controls: Record<string, StageControls>;
  vocabulary: StageVocabulary;
}

// One bar per stage (the look-and-feel draft's stepper). The bar is a rough
// visual hint only: the status word is written under each label, and the
// accessible name (aria-label) states it too, which is what the end-to-end
// tests and a screen reader read. Current is the solid primary bar plus a
// weight step, done a mid grey, everything still ahead the track colour.
const BAR_CLASS_BY_STATUS: Record<StageStatus, string> = {
  upcoming: "bg-surface-tertiary",
  scheduled: "bg-surface-tertiary",
  done: "bg-text-tertiary",
  skipped: "bg-surface-tertiary",
};

export function StageStepper({ opportunity, companyName, stages, currentStageId, controls, vocabulary }: StageStepperProps) {
  const [openStageId, setOpenStageId] = React.useState<string | null>(null);
  const [editStagesOpen, setEditStagesOpen] = React.useState(false);
  const isClosed = opportunity.status === "closed";
  const openStage = stages.find((stage) => stage.id === openStageId) ?? null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:justify-between sm:gap-4">
        <nav aria-label="Stages" className="w-full min-w-0 sm:flex-1">
          {/* Two columns on a phone, one equal column per stage from md up.
              The negative margin lines the labels up with the page edge
              while each step keeps its own padding for the hover fill. */}
          <ol className="-mx-2 grid grid-cols-2 gap-1 md:auto-cols-fr md:grid-flow-col md:grid-cols-none">
            {stages.map((stage) => {
              const isCurrent = stage.id === currentStageId;
              const statusWord = isCurrent ? "current" : STAGE_STATUS_WORDS[stage.status];
              return (
                <li key={stage.id} className="flex min-w-0 flex-col">
                  <button
                    type="button"
                    aria-current={isCurrent ? "step" : undefined}
                    aria-label={`${stage.label}, ${statusWord}`}
                    onClick={() => setOpenStageId(stage.id)}
                    className={cn(
                      "flex w-full flex-col items-start gap-1.5 rounded-lg p-2 text-left text-sm text-foreground transition-colors hover:bg-surface-hover",
                      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    )}
                  >
                    <span aria-hidden className={cn("h-1 w-full rounded-full", isCurrent ? "bg-primary" : BAR_CLASS_BY_STATUS[stage.status])} />
                    {/* Current is also a weight step, so it never rests on
                        the bar's colour alone. */}
                    <span
                      className={cn(
                        "w-full truncate font-medium",
                        isCurrent && "font-semibold",
                        !isCurrent && stage.status !== "done" && "text-muted-foreground",
                      )}
                    >
                      {stage.label}
                    </span>
                    {/* The status word: previously only in aria-label, so a
                        sighted user had no textual way to tell current, done,
                        scheduled, skipped and upcoming apart (WCAG 1.4.1) -
                        stated here as plain visible text too. aria-label
                        above still fixes the accessible name character for
                        character, so this addition does not change it. */}
                    <span className="w-full truncate text-xs text-muted-foreground">{statusWord}</span>
                  </button>
                  {/* The date lives outside the button as plain adjacent
                      text, not inside the accessible name: only a scheduled
                      step's scheduledAt or a done step's completedAt has one
                      worth showing. */}
                  {stage.status === "scheduled" && stage.scheduledAt ? (
                    <span className="truncate px-2 text-xs text-muted-foreground">
                      <LocalTime value={stage.scheduledAt} mode="datetime" />
                    </span>
                  ) : null}
                  {stage.status === "done" && stage.completedAt ? (
                    <span className="truncate px-2 text-xs text-muted-foreground">
                      <LocalTime value={stage.completedAt} mode="date" />
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </nav>
        <Button variant="outline" className="sm:mt-2" disabled={isClosed} onClick={() => setEditStagesOpen(true)}>
          Edit stages
        </Button>
      </div>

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
