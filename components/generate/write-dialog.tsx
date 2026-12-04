"use client";

import * as React from "react";
import { startGenerationAction } from "@/app/(app)/jobs/[slug]/generate-actions";
import { useAnnounce } from "@/components/live-announcer";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { describeInputs, TASK_WORDS } from "@/lib/generate/describe";
import type { WriteFacts } from "@/lib/generate/facts";
import { START_MESSAGES } from "@/lib/generate/messages";
import { NOTE_MAX, type StartError, type WriteTask } from "@/lib/generate/values";
import type { Result } from "@/lib/result";
import { CostLine } from "@/components/credits/cost-line";
import { WritePaywall, type CreditsView } from "@/components/credits/write-paywall";
import { noteRunStarted } from "@/components/generate/started-runs";
import { TASK_COSTS } from "@/lib/credits/costs";
import { refusalMessage } from "@/lib/credits/refusal";

type Started = Result<{ generationId: string; reused: boolean; credits: number }, StartError>;

/**
 * The trigger and the dialog for one document. It already holds the facts it
 * shows (what a run will read, which version this adds), so opening it makes no
 * request; the one request is the button inside.
 */
export function WriteDialog({
  task,
  opportunityId,
  stageId,
  stageLabel,
  documentKey,
  facts,
  onStarted,
  start = (input) => startGenerationAction(input),
  credits,
  variant = "outline",
}: {
  task: WriteTask;
  opportunityId: string;
  stageId?: string;
  stageLabel?: string | null;
  documentKey: string;
  facts: WriteFacts;
  onStarted: () => void;
  start?: (input: { task: WriteTask; opportunityId: string; stageId?: string; note?: string }) => Promise<Started>;
  // The account's credits when they are metered ("6 credits, 412 left", or the
  // paywall); absent on a self-hosted copy.
  credits?: CreditsView | null;
  variant?: "outline" | "default";
}) {
  const announce = useAnnounce();
  const noteId = React.useId();
  const [open, setOpen] = React.useState(false);
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const word = TASK_WORDS[task];
  const takesNote = task === "tailored_cv" || task === "cover_letter";
  const existing = facts.versions[documentKey] ?? null;
  const needsBrief = takesNote && facts.fitBriefVersion === null;
  const cost = TASK_COSTS[task];
  const cannotPay = credits ? credits.remaining < cost : false;
  const line = describeInputs({
    task,
    hasResume: facts.hasResume,
    postingCapturedAt: facts.postingCapturedAt ? new Date(facts.postingCapturedAt) : null,
    fitBrief: facts.fitBriefVersion === null ? null : { version: facts.fitBriefVersion },
    stageLabel: stageLabel ?? null,
  });

  async function run(which: WriteTask) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await start({
      task: which,
      opportunityId,
      stageId: which === "question_bank" ? stageId : undefined,
      note: takesNote && which === task && note.trim() !== "" ? note.trim() : undefined,
    });
    setBusy(false);
    if (!result.ok) {
      const message =
        result.code === "no_credits" ||
        result.code === "cap_task_day" ||
        result.code === "cap_day" ||
        result.code === "cap_global" ||
        result.code === "suspended" ||
        result.code === "quota_storage"
          ? refusalMessage(result.code, { contactEmail: credits?.contactEmail, dailyCap: credits?.dailyCap })
          : result.message || START_MESSAGES[result.code];
      setError(message);
      announce(message);
      return;
    }
    noteRunStarted(result.data.generationId);
    setOpen(false);
    setNote("");
    announce(`Writing your ${TASK_WORDS[which]}`);
    onStarted();
  }

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size="sm"
        onClick={() => {
          setError(null);
          setOpen(true);
          if (cannotPay) announce(refusalMessage("no_credits"));
        }}
      >
        {stageLabel ? `Write question bank for ${stageLabel}` : `Write ${word}`}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{`Write your ${word}`}</DialogTitle>
          <DialogDescription>{`Reads: ${line}.`}</DialogDescription>
        </DialogHeader>
        {existing !== null ? (
          <p className="text-sm text-muted-foreground">
            {`This adds version ${existing + 1}. Your edits to version ${existing} stay in the list.`}
          </p>
        ) : null}
        {needsBrief ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-muted-foreground">A fit brief makes this one sharper, and it is the first thing to write.</p>
            <div>
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void run("fit_brief")}>
                {credits ? `Write a fit brief first (${TASK_COSTS.fit_brief} credits)` : "Write a fit brief first"}
              </Button>
            </div>
          </div>
        ) : null}
        {takesNote ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={noteId} className="text-sm font-medium">
              Note (optional)
            </label>
            <Textarea
              id={noteId}
              value={note}
              maxLength={NOTE_MAX}
              rows={3}
              onChange={(event) => setNote(event.target.value)}
              className="min-w-0"
            />
            <p className="text-xs text-muted-foreground">{`${note.length} of ${NOTE_MAX} characters`}</p>
          </div>
        ) : null}
        {credits && !cannotPay ? <CostLine credits={cost} remaining={credits.remaining} /> : null}
        {credits && cannotPay ? <WritePaywall credits={credits} cost={cost} /> : null}
        {error ? (
          <p role="alert" className="break-words text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          {cannotPay ? null : (
            <Button type="button" disabled={busy} onClick={() => void run(task)}>
              Start writing
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
      </Dialog>
    </>
  );
}
