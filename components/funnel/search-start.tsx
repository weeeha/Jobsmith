"use client";

import * as React from "react";

import { FieldRow } from "@/components/super-ai/field-row";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatIsoDate } from "@/lib/funnel/format";
import { submitViaTransition } from "@/lib/forms/submit";
import type { FormState } from "@/lib/forms/state";

type SearchStartAction = (prev: FormState, formData: FormData) => Promise<FormState>;

/** "This search started on 1 Sep 2026" with an Edit button, or a prompt to set the date. */
export function SearchStart({ value, action }: { value: string | null; action: SearchStartAction }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <p className="text-muted-foreground">{value ? `This search started on ${formatIsoDate(value)}` : "Set when this search started"}</p>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        {value ? "Edit" : "Set date"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          {/* A separate component so each open mounts a fresh action state. */}
          <SearchStartForm value={value} action={action} onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SearchStartForm({ value, action, onDone }: { value: string | null; action: SearchStartAction; onDone: () => void }) {
  const [state, dispatch, pending] = React.useActionState<FormState, FormData>(action, undefined);
  React.useEffect(() => {
    if (state?.ok) onDone();
  }, [state, onDone]);
  const error = state?.ok === false ? (state.fieldErrors?.searchStartedOn ?? state.message) : undefined;
  return (
    <form noValidate onSubmit={(event) => submitViaTransition(event, dispatch)} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>When did this search start?</DialogTitle>
        <DialogDescription>The Funnel counts jobs that started on or after this day. Leave it empty to clear it.</DialogDescription>
      </DialogHeader>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <FieldRow label="Start date">
        {(id, describedBy) => (
          <Input
            id={id}
            type="date"
            name="searchStartedOn"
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
