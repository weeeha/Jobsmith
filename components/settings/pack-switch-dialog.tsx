"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export type PackOption = {
  id: string;
  name: string;
  description: string;
  /** Visible stage labels in kind order. */
  stages: { label: string }[];
  /** Stored seniority choices (generic labels) that this pack's list does not have. */
  outsideSeniority: string[];
};

// "Junior", "Junior and Lead", "Junior, Lead and Staff".
export function joinLabels(labels: readonly string[]): string {
  if (labels.length <= 1) return labels.join("");
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

export function PackSwitchDialog(props: {
  target: PackOption | null;
  pending: boolean;
  error: string | null;
  onCancel: () => void;
  onSwitch: () => void;
  finalFocus: () => HTMLElement | null;
}): React.ReactElement {
  const { target } = props;
  return (
    <Dialog open={target !== null} onOpenChange={(open) => (open ? undefined : props.onCancel())}>
      <DialogContent finalFocus={props.finalFocus}>
        {target ? (
          <>
            <DialogHeader>
              <DialogTitle>{`Switch to ${target.name}`}</DialogTitle>
              <DialogDescription>{target.description}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-3 text-sm">
              <p className="font-medium">Board columns are renamed now</p>
              <ol aria-label={`${target.name} stages`} className="list-decimal pl-5 text-muted-foreground">
                {target.stages.map((stage, index) => (
                  <li key={`${index}-${stage.label}`}>{stage.label}</li>
                ))}
              </ol>
              <p>Jobs you already have keep their stages, scores and documents</p>
              {target.outsideSeniority.length > 0 ? (
                <p>
                  {`Your saved seniority choices ${joinLabels(target.outsideSeniority)} are not in this pack's list. They stay checked until you remove them.`}
                </p>
              ) : null}
              {props.error ? (
                <p role="alert" className="text-destructive">
                  {props.error}
                </p>
              ) : null}
            </div>
            <DialogFooter>
              <Button disabled={props.pending} onClick={props.onSwitch}>
                Switch
              </Button>
              <Button variant="outline" onClick={props.onCancel}>
                Cancel
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
