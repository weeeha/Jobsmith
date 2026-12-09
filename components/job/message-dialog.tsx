"use client";

import * as React from "react";
import { Plus } from "lucide-react";

import { addMessageAction, updateMessageAction } from "@/app/(app)/jobs/[slug]/message-actions";
import { FieldRow } from "@/components/super-ai/field-row";
import { SEGMENTED_GROUP_CLASS, SEGMENTED_ITEM_CLASS } from "@/components/segmented";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { submitViaTransition } from "@/lib/forms/submit";
import { focusWasLost } from "@/lib/dom/focus";
import { CHANNEL_LABELS } from "@/lib/messages/threads";
import { MESSAGE_CHANNELS, type MessageChannel, type MessageDirection } from "@/lib/db/schema/message";
import type { FormState } from "@/lib/forms/state";

// A plain marker, so a deleted message's row can hand focus back to the Add
// button (the row itself unmounts once the revalidated list lands).
export const ADD_MESSAGE_TRIGGER_SELECTOR = "[data-messages-add-trigger]";

// Deleting the last message swaps the list for the empty state, whose Add
// button is a new element. A delete sets this, and the next Add button to
// mount takes focus if nothing else holds it.
let focusAddOnMount = false;

/** Moves focus to the Add button now, and to the one that replaces it if the list empties. */
export function focusAddMessage() {
  focusAddOnMount = true;
  // Only for the refresh this delete causes, not a later page.
  window.setTimeout(() => {
    focusAddOnMount = false;
  }, 3000);
  document.querySelector<HTMLButtonElement>(ADD_MESSAGE_TRIGGER_SELECTOR)?.focus();
}

const CHANNEL_ITEMS: Record<string, string> = Object.fromEntries(MESSAGE_CHANNELS.map((c) => [c, CHANNEL_LABELS[c]]));
const DIRECTION_LABELS: Record<MessageDirection, string> = { in: "Received", out: "Sent" };

export type MessageFormInitial = {
  direction: MessageDirection;
  channel: MessageChannel;
  person: string;
  subject: string;
  bodyMd: string;
  sentAt: Date;
};

type MessageFormMode = { mode: "add" } | { mode: "edit"; messageId: string; initial: MessageFormInitial };

export function MessageDialogTrigger({
  opportunityId,
  people,
  jobLabel,
}: {
  opportunityId: string;
  people: string[];
  jobLabel: string;
}) {
  const [open, setOpen] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (!focusAddOnMount) return;
    focusAddOnMount = false;
    if (focusWasLost()) triggerRef.current?.focus();
  }, []);
  return (
    <>
      <Button ref={triggerRef} data-messages-add-trigger="" onClick={() => setOpen(true)}>
        <Plus aria-hidden="true" />
        Add message
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          {/* A separate component, so every reopen starts a fresh form. */}
          <MessageForm
            onOpenChange={setOpen}
            opportunityId={opportunityId}
            people={people}
            jobLabel={jobLabel}
            mode={{ mode: "add" }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

export function MessageEditDialog({
  open,
  onOpenChange,
  opportunityId,
  people,
  jobLabel,
  messageId,
  initial,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  opportunityId: string;
  people: string[];
  jobLabel: string;
  messageId: string;
  initial: MessageFormInitial;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <MessageForm
          onOpenChange={onOpenChange}
          opportunityId={opportunityId}
          people={people}
          jobLabel={jobLabel}
          mode={{ mode: "edit", messageId, initial }}
        />
      </DialogContent>
    </Dialog>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");

/** A Date as the value a datetime-local input takes, in the browser's own zone. */
function toLocalInput(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** The datetime-local value as an ISO instant, or "" when it is empty or not a date. */
function toIso(local: string): string {
  if (!local) return "";
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function MessageForm({
  onOpenChange,
  opportunityId,
  people,
  jobLabel,
  mode,
}: {
  onOpenChange: (open: boolean) => void;
  opportunityId: string;
  people: string[];
  jobLabel: string;
  mode: MessageFormMode;
}) {
  const action =
    mode.mode === "add"
      ? addMessageAction.bind(null, opportunityId)
      : updateMessageAction.bind(null, opportunityId, mode.messageId);
  const [state, formAction, pending] = React.useActionState<FormState, FormData>(action, undefined);
  const submitRef = React.useRef<HTMLButtonElement>(null);
  // A snapshot, as in person-dialog.tsx: the form stays mounted through a
  // failed save and through the dialog's closing animation.
  const [initial] = React.useState<MessageFormInitial | null>(mode.mode === "edit" ? mode.initial : null);
  const [direction, setDirection] = React.useState<MessageDirection>(initial?.direction ?? "in");
  const [when, setWhen] = React.useState(() => toLocalInput(initial?.sentAt ?? new Date()));
  const datalistId = React.useId();
  const directionLabelId = React.useId();

  React.useEffect(() => {
    if (state?.ok) onOpenChange(false);
    else if (state?.ok === false) submitRef.current?.focus();
  }, [state, onOpenChange]);

  const fieldErrors = state?.ok === false ? state.fieldErrors : undefined;

  return (
    <form onSubmit={(event) => submitViaTransition(event, formAction)} noValidate className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>{mode.mode === "add" ? "Add message" : "Edit message"}</DialogTitle>
        <DialogDescription>An email, LinkedIn message or call about {jobLabel}.</DialogDescription>
      </DialogHeader>

      {state?.ok === false ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}

      <div className="flex max-h-96 flex-col gap-3 overflow-y-auto">
        <div className="flex flex-col gap-1.5">
          <span id={directionLabelId} className="text-sm font-medium text-foreground">
            Direction
          </span>
          <ToggleGroup
            spacing={0.5}
            value={[direction]}
            onValueChange={(value: string[]) => {
              const next = value[value.length - 1];
              if (next === "in" || next === "out") setDirection(next);
            }}
            aria-labelledby={directionLabelId}
            className={SEGMENTED_GROUP_CLASS}
          >
            {(["in", "out"] as const).map((value) => (
              <ToggleGroupItem key={value} value={value} className={SEGMENTED_ITEM_CLASS}>
                {DIRECTION_LABELS[value]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <input type="hidden" name="direction" value={direction} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <FieldRow label="Channel" hint={fieldErrors?.channel}>
            {(id) => (
              <Select id={id} name="channel" defaultValue={initial?.channel ?? "email"} items={CHANNEL_ITEMS}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MESSAGE_CHANNELS.map((channel) => (
                    <SelectItem key={channel} value={channel}>
                      {CHANNEL_LABELS[channel]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FieldRow>

          <FieldRow label="Date" hint={fieldErrors?.sentAt}>
            {(id, describedBy) => (
              <>
                <Input
                  id={id}
                  type="datetime-local"
                  value={when}
                  onChange={(event) => setWhen(event.target.value)}
                  aria-describedby={describedBy}
                  aria-invalid={Boolean(fieldErrors?.sentAt)}
                />
                <input type="hidden" name="sentAt" value={toIso(when)} />
              </>
            )}
          </FieldRow>
        </div>

        <FieldRow label="Person" hint={fieldErrors?.person}>
          {(id, describedBy) => (
            <>
              <Input
                id={id}
                name="person"
                list={datalistId}
                placeholder="Pick someone on this job or type a name"
                defaultValue={initial?.person ?? ""}
                aria-describedby={describedBy}
                aria-invalid={Boolean(fieldErrors?.person)}
              />
              <datalist id={datalistId}>
                {people.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </>
          )}
        </FieldRow>

        <FieldRow label="Subject" hint={fieldErrors?.subject}>
          {(id, describedBy) => (
            <Input
              id={id}
              name="subject"
              placeholder="Optional"
              defaultValue={initial?.subject ?? ""}
              aria-describedby={describedBy}
              aria-invalid={Boolean(fieldErrors?.subject)}
            />
          )}
        </FieldRow>

        <FieldRow label="Message" hint={fieldErrors?.bodyMd}>
          {(id, describedBy) => (
            <Textarea
              id={id}
              name="bodyMd"
              className="min-h-32"
              defaultValue={initial?.bodyMd ?? ""}
              aria-describedby={describedBy}
              aria-invalid={Boolean(fieldErrors?.bodyMd)}
            />
          )}
        </FieldRow>
      </div>

      <DialogFooter>
        <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
        <Button ref={submitRef} type="submit" disabled={pending}>
          Save message
        </Button>
      </DialogFooter>
    </form>
  );
}
