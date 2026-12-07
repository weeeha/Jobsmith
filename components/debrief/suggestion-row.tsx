"use client";

import * as React from "react";
import { Check, Circle, Pencil, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DEBRIEF_COPY } from "@/lib/debrief/copy";
import { MarkChip } from "@/components/prep/mark-chip";
import type { RowModel } from "@/lib/debrief/view";
import type { MarkLevel, SuggestionStatus } from "@/lib/debrief/values";
import { cn } from "@/lib/utils";

const R = DEBRIEF_COPY.review;

function Mark({ level }: { level: MarkLevel | null }) {
  if (level === null) {
    return <span className="rounded-md border border-border px-1.5 py-0.5 text-xs text-muted-foreground">{R.unmarked}</span>;
  }
  return <MarkChip level={level} />;
}

// One suggestion. The row itself takes focus so A, E and R act on it; the
// keys never act globally, and Accept, Reject and Edit stay in tab order for
// anyone not using them.
export function SuggestionRow(props: {
  model: RowModel;
  status: SuggestionStatus;
  applied: boolean;
  busy: boolean;
  onDecide(decision: "accept" | "reject"): void;
  onEdit(): void;
}): React.ReactElement {
  const { model } = props;
  const titleId = React.useId();
  const accepted = props.status === "accepted";
  const rejected = props.status === "rejected";
  const locked = props.applied || props.busy;
  // While a decision saves the buttons stay focusable (aria-disabled, not
  // disabled), so keyboard focus does not drop to the page.
  const guard = (fn: () => void) => () => {
    if (!locked) fn();
  };
  const busyProps = { "aria-disabled": props.busy || undefined, className: props.busy ? "opacity-50" : undefined };

  function onKeyDown(event: React.KeyboardEvent<HTMLLIElement>) {
    if (event.target !== event.currentTarget || event.metaKey || event.ctrlKey || event.altKey || locked) return;
    const key = event.key.toLowerCase();
    if (key === "a") props.onDecide("accept");
    else if (key === "r") props.onDecide("reject");
    else if (key === "e") props.onEdit();
    else return;
    event.preventDefault();
  }

  const state = props.applied ? R.applied : accepted ? R.accepted : rejected ? R.rejected : R.notDecided;

  return (
    <li
      tabIndex={0}
      aria-labelledby={titleId}
      aria-describedby={`${titleId}-state`}
      onKeyDown={onKeyDown}
      className={cn(
        "flex flex-col gap-3 border-b border-border px-3 py-4 outline-none last:border-b-0 focus-visible:ring-2 focus-visible:ring-ring sm:flex-row sm:items-start",
        rejected && "opacity-60",
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p id={titleId} className="text-base font-medium break-words text-foreground">
          {model.title}
        </p>
        {model.lines.map((line, i) => {
          if (line.kind === "warning") {
            return (
              <p key={i} className="inline-flex items-center gap-1 text-sm text-status-action">
                <TriangleAlert aria-hidden="true" className="size-4" />
                {line.text}
              </p>
            );
          }
          if (line.kind === "mark") {
            return (
              <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="w-16 shrink-0 text-muted-foreground">{line.label}</span>
                {line.already && line.to ? (
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    {R.already} <Mark level={line.to} />
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <Mark level={line.from} /> <span className="text-muted-foreground">to</span> <Mark level={line.to} />
                  </span>
                )}
              </div>
            );
          }
          if (line.kind === "text" && line.label === null) {
            return (
              <p key={i} className="text-sm break-words text-muted-foreground">
                {model.badge && i === 0 ? <span className="mr-2 font-medium text-foreground">{model.badge}</span> : null}
                {line.text}
              </p>
            );
          }
          return (
            <div key={i} className="flex gap-2 text-sm">
              <span className="w-16 shrink-0 text-muted-foreground">{line.kind === "text" ? line.label : null}</span>
              <span className="min-w-0 break-words whitespace-pre-line text-foreground">{line.text}</span>
            </div>
          );
        })}
        {model.badge && model.lines[0]?.kind !== "text" ? (
          <p className="text-sm font-medium text-foreground">{model.badge}</p>
        ) : null}
        <p id={`${titleId}-state`} className="sr-only">
          {state}
        </p>
      </div>
      <div className="flex shrink-0 flex-col gap-2 sm:items-end">
        {props.applied ? (
          <span className="inline-flex items-center gap-1 text-sm font-medium text-status-approved">
            <Check aria-hidden="true" className="size-4" />
            {R.applied}
          </span>
        ) : (
          <div className="flex gap-2 sm:gap-0" role="group" aria-label={model.title}>
            <Button
              type="button"
              variant="outline"
              aria-pressed={accepted}
              aria-disabled={busyProps["aria-disabled"]}
              onClick={guard(() => props.onDecide("accept"))}
              className={cn(
                "flex-1 sm:rounded-r-none",
                busyProps.className,
                accepted && "border-status-approved-border bg-status-approved-soft text-status-approved hover:bg-status-approved-soft",
              )}
            >
              {accepted ? <Check aria-hidden="true" /> : null}
              {R.accept}
            </Button>
            <Button
              type="button"
              variant="outline"
              aria-pressed={rejected}
              aria-disabled={busyProps["aria-disabled"]}
              onClick={guard(() => props.onDecide("reject"))}
              className={cn("flex-1 sm:-ml-px sm:rounded-l-none", rejected && "border-foreground", busyProps.className)}
            >
              <Circle aria-hidden="true" />
              {R.reject}
            </Button>
          </div>
        )}
        {props.applied ? null : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-disabled={busyProps["aria-disabled"]}
            onClick={guard(props.onEdit)}
            className={cn("sm:self-end", busyProps.className)}
          >
            <Pencil aria-hidden="true" />
            {R.edit}
          </Button>
        )}
      </div>
    </li>
  );
}
