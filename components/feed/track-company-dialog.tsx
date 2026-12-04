"use client";

import * as React from "react";

import { editLinkAction, trackCompanyAction, type TrackActionState } from "@/app/(app)/companies/actions";
import { useAnnounce } from "@/components/live-announcer";
import { FieldRow } from "@/components/super-ai/field-row";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { submitViaTransition } from "@/lib/forms/submit";

type Mode = "track" | "edit";

type Props = {
  mode: Mode;
  // A card passes its company; the page-level button leaves both out and asks for the name.
  companyId?: string;
  companyName?: string;
  initialLink?: string;
  triggerLabel: string;
  triggerVariant?: "default" | "outline" | "ghost";
  triggerSize?: "default" | "sm" | "xs";
  /** Extra classes for the trigger button (a card hides its actions until hover or focus). */
  triggerClassName?: string;
  /** Controlled open state, for a menu item that opens this dialog; the dialog then renders no trigger of its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export function TrackCompanyDialog(props: Props) {
  const [ownOpen, setOwnOpen] = React.useState(false);
  const controlled = props.open !== undefined;
  const open = controlled ? props.open === true : ownOpen;
  const setOpen = (next: boolean) => (controlled ? props.onOpenChange?.(next) : setOwnOpen(next));
  return (
    <>
      {controlled ? null : (
        <Button
          type="button"
          variant={props.triggerVariant ?? "outline"}
          size={props.triggerSize ?? "sm"}
          className={props.triggerClassName}
          onClick={() => setOpen(true)}
        >
          {props.triggerLabel}
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          {/* A separate component so its action state starts fresh each time the dialog opens. */}
          <TrackForm {...props} onClose={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}

function TrackForm({ mode, companyId, companyName, initialLink, onClose }: Props & { onClose: () => void }) {
  const action = mode === "edit" ? editLinkAction : trackCompanyAction;
  const [state, formAction, pending] = React.useActionState<TrackActionState, FormData>(action, undefined);
  const announce = useAnnounce();
  const linkRef = React.useRef<HTMLInputElement>(null);
  const submitRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (state === undefined) return;
    if (state.ok) {
      announce(state.data.message);
      return;
    }
    if (state.fieldErrors?.link) linkRef.current?.focus();
    else submitRef.current?.focus();
  }, [state, announce]);

  const linkError = state?.ok === false ? state.fieldErrors?.link : undefined;
  const nameLocked = companyName !== undefined;

  // The dialog stays open after a success so the sentence of the first scan can be read; "Done" closes it.
  if (state?.ok) {
    return (
      <div className="flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle>{mode === "edit" ? "Link saved" : "Tracking started"}</DialogTitle>
          <DialogDescription>{state.data.message}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </div>
    );
  }

  return (
    <form onSubmit={(event) => submitViaTransition(event, formAction)} noValidate className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{mode === "edit" ? "Edit link" : "Track a company"}</DialogTitle>
        <DialogDescription>
          Jobsmith checks the company&apos;s jobs on a schedule and shows new roles on Feed.
        </DialogDescription>
      </DialogHeader>
      {state?.ok === false && !linkError ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
      {companyId ? <input type="hidden" name="companyId" value={companyId} /> : null}
      <div className="flex flex-col gap-3">
        {mode === "track" ? (
          <FieldRow label="Company">
            {(id) =>
              nameLocked ? (
                <Input id={id} name="name" defaultValue={companyName} readOnly />
              ) : (
                <Input id={id} name="name" autoComplete="off" />
              )
            }
          </FieldRow>
        ) : null}
        <FieldRow
          label="Link"
          error={linkError} hint="A Greenhouse, Ashby or Lever board, or the careers page."
        >
          {(id, describedBy) => (
            <Input
              id={id}
              type="url"
              name="link"
              ref={linkRef}
              defaultValue={initialLink}
              placeholder="https://"
              aria-describedby={describedBy}
              aria-invalid={Boolean(linkError)}
            />
          )}
        </FieldRow>
      </div>
      <p role="status" className="text-sm text-muted-foreground">
        {pending ? "Checking the jobs page. This takes a few seconds." : ""}
      </p>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button ref={submitRef} type="submit" disabled={pending}>
          {mode === "edit" ? "Save link" : "Track"}
        </Button>
      </DialogFooter>
    </form>
  );
}
