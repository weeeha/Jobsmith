"use client";

import * as React from "react";

import { FieldRow } from "@/components/super-ai/field-row";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { submitViaTransition } from "@/lib/forms/submit";
import type { FormState } from "@/lib/forms/state";
import { WEEKLY_GOAL_MAX } from "@/lib/preferences/schema";

export type WeeklyGoalAction = (prev: FormState, formData: FormData) => Promise<FormState>;

/** "Weekly goal: 3 applications" with an Edit button, or a prompt to set one. */
export function WeeklyGoal({ value, action }: { value: number | null; action: WeeklyGoalAction }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <p className="text-muted-foreground">
        {value === null ? "No weekly goal set" : `Weekly goal: ${value} ${value === 1 ? "application" : "applications"}`}
      </p>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        {value === null ? "Set goal" : "Edit goal"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          {/* A separate component so each open mounts a fresh action state. */}
          <WeeklyGoalForm value={value} action={action} onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function WeeklyGoalForm({ value, action, onDone }: { value: number | null; action: WeeklyGoalAction; onDone: () => void }) {
  const [state, dispatch, pending] = React.useActionState<FormState, FormData>(action, undefined);
  React.useEffect(() => {
    if (state?.ok) onDone();
  }, [state, onDone]);
  const error = state?.ok === false ? (state.fieldErrors?.weeklyGoal ?? state.message) : undefined;
  return (
    <form noValidate onSubmit={(event) => submitViaTransition(event, dispatch)} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>How many applications a week?</DialogTitle>
        <DialogDescription>The weekly chart draws this as a line and counts the weeks that reached it. Leave it empty to clear the goal.</DialogDescription>
      </DialogHeader>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <FieldRow label="Applications a week">
        {(id, describedBy) => (
          <Input
            id={id}
            type="number"
            inputMode="numeric"
            min={1}
            max={WEEKLY_GOAL_MAX}
            step={1}
            name="weeklyGoal"
            // A save changes the stored goal while the dialog closes; a fresh input avoids a changed default.
            key={value ?? "none"}
            defaultValue={value ?? ""}
            aria-describedby={describedBy}
            aria-invalid={Boolean(error)}
          />
        )}
      </FieldRow>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}
