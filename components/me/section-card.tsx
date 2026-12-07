"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { toast } from "sonner";

import { saveMeSectionAction } from "@/app/(app)/me/actions";
import { useAnnounce } from "@/components/live-announcer";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import type { MeSection } from "@/lib/me/doc";
import { cn } from "@/lib/utils";

export const SECTION_LABELS: Record<MeSection, string> = {
  header: "Header",
  about: "About",
  experience: "Experience",
  skills: "Skills",
  education: "Education",
};

export type SaveOutcome = { ok: true } | { ok: false; message: string; fields: Record<string, string> };

/**
 * Saves one section of the Me document. Success is announced and toasted ("About saved");
 * a failure is toasted and returned with its field messages, so the caller keeps its form open.
 */
export function useSaveMe(): (section: MeSection, value: unknown, done?: string) => Promise<SaveOutcome> {
  const announce = useAnnounce();
  return React.useCallback(
    async (section, value, done) => {
      let result: Awaited<ReturnType<typeof saveMeSectionAction>> | null = null;
      try {
        result = await saveMeSectionAction(section, value);
      } catch (error) {
        console.error("save me section failed", error);
      }
      if (result?.ok) {
        const message = done ?? `${SECTION_LABELS[section]} saved`;
        toast.success(message);
        announce(message);
        return { ok: true };
      }
      const message = result ? result.message : "Could not save. Try again.";
      toast.error(message);
      announce(message);
      return { ok: false, message, fields: result ? result.fields : {} };
    },
    [announce],
  );
}

/**
 * Told when a form inside it starts and ends a save. The fill review wraps its Change editors
 * in one, so Accept all and the other proposal buttons wait while such a save runs.
 */
export const SavingContext = React.createContext<((saving: boolean) => void) | null>(null);

/** The form state every editor shares: one pending flag, the last failure, its field messages. */
export function useSectionForm(section: MeSection, onClose: (saved: boolean) => void) {
  const saveMe = useSaveMe();
  const onSaving = React.useContext(SavingContext);
  const [pending, setPending] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [fields, setFields] = React.useState<Record<string, string>>({});
  const submit = React.useCallback(
    async (value: unknown) => {
      setPending(true);
      setMessage(null);
      setFields({});
      onSaving?.(true);
      const outcome = await saveMe(section, value);
      onSaving?.(false);
      setPending(false);
      if (outcome.ok) {
        onClose(true);
      } else {
        setMessage(outcome.message);
        setFields(outcome.fields);
      }
    },
    [onClose, onSaving, saveMe, section],
  );
  return { pending, message, fields, submit };
}

/** A labelled control with its hint and its message, wired with aria-describedby. */
export function Field({
  label,
  error,
  hint,
  className,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  className?: string;
  children: (props: { id: string; "aria-invalid": true | undefined; "aria-describedby": string | undefined }) => React.ReactNode;
}) {
  const id = React.useId();
  const note = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": note })}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Save and Cancel, with the failure under them. Save is the one filled button of a form. */
export function EditBar({ pending, message, onCancel, saveLabel = "Save" }: { pending: boolean; message: string | null; onCancel: () => void; saveLabel?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="submit" disabled={pending}>
        {saveLabel}
      </Button>
      <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
        Cancel
      </Button>
      {message ? (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      ) : null}
    </div>
  );
}

/** One line of what is missing and the one action that fills it. */
export function EmptyLine({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-muted-foreground">
      <p className="max-w-prose min-w-64 flex-1">{text}</p>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

/** A key for a row in an editor that is not saved yet. */
export const newKey = (): string => crypto.randomUUID();

export function AddIcon() {
  return <Plus data-icon="inline-start" aria-hidden="true" />;
}

type EditorContext = { close: (saved: boolean) => void; adding: boolean; target?: string };

/**
 * A section of the profile in three modes. Empty: its sentence and one action. View: the
 * content and an Edit button. Edit: the section's form in place of the content; Cancel
 * brings the view back without a request.
 */
export function SectionCard({
  title,
  isEmpty,
  emptyText,
  emptyAction,
  addLabel,
  headerAddLabel,
  noSectionEdit,
  view,
  editor,
}: {
  title: string;
  isEmpty: boolean;
  emptyText: string;
  /** Replaces the default empty-state button, for a section that is edited elsewhere. */
  emptyAction?: React.ReactNode;
  addLabel: string;
  /** A second, quieter entry in the header of a filled section (Add role). */
  headerAddLabel?: string;
  /** A section whose items each have their own Edit: the header has no Edit for the whole. */
  noSectionEdit?: boolean;
  /**
   * The content, or a function of `open` (opens the form on one item by id) and `focusTitle`
   * (moves focus to the card's heading, for an item whose own button is about to go away).
   */
  view: React.ReactNode | ((open: (id: string) => void, focusTitle: () => void) => React.ReactNode);
  editor: (ctx: EditorContext) => React.ReactNode;
}) {
  const headingId = React.useId();
  const [editing, setEditing] = React.useState<false | { adding: boolean; target?: string }>(false);
  const wasEditing = React.useRef(false);
  const rootRef = React.useRef<HTMLDivElement>(null);

  // After a form closes, focus goes back to the card's own action instead of the page top.
  React.useEffect(() => {
    if (editing) {
      wasEditing.current = true;
    } else if (wasEditing.current) {
      wasEditing.current = false;
      rootRef.current?.querySelector<HTMLElement>("[data-me-action]")?.focus();
    }
  }, [editing]);

  const close = React.useCallback(() => setEditing(false), []);
  const focusTitle = React.useCallback(() => document.getElementById(headingId)?.focus(), [headingId]);

  return (
    <Card ref={rootRef} role="region" aria-labelledby={headingId} data-slot="me-section">
      <CardHeader className="items-center">
        <CardTitle>
          <h2 id={headingId} tabIndex={-1} className="rounded-sm text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {title}
          </h2>
        </CardTitle>
        {!editing && !isEmpty ? (
          <CardAction className="self-center">
            <div className="flex items-center gap-1">
            {headerAddLabel ? (
              <Button variant="ghost" data-me-action onClick={() => setEditing({ adding: true })}>
                <AddIcon />
                {headerAddLabel}
              </Button>
            ) : null}
            {noSectionEdit ? null : (
              <Button variant="ghost" aria-label={`Edit ${title}`} data-me-action={headerAddLabel ? undefined : ""} onClick={() => setEditing({ adding: false })}>
                Edit
              </Button>
            )}
            </div>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {editing ? (
          editor({ close, adding: editing.adding, target: editing.target })
        ) : isEmpty ? (
          <EmptyLine text={emptyText}>
            {emptyAction ?? (
              <Button variant="outline" data-me-action onClick={() => setEditing({ adding: true })}>
                <AddIcon />
                {addLabel}
              </Button>
            )}
          </EmptyLine>
        ) : typeof view === "function" ? (
          view(
            (id) => setEditing({ adding: false, target: id }),
            focusTitle,
          )
        ) : (
          view
        )}
      </CardContent>
    </Card>
  );
}

/** A summary card that is one link: the whole card opens the page, and focus draws a ring around it. */
export function LinkCard({ title, href, note, children }: { title: string; href: string; note?: string; children: React.ReactNode }) {
  return (
    <Card className="relative hover:shadow-lift-hover" data-slot="me-link-card">
      <CardHeader className="items-center">
        <CardTitle>
          <h2 className="text-sm font-semibold">
            <Link href={href} className="inline-flex min-h-8 items-center underline-offset-4 outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:underline focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring">
              {title}
            </Link>
          </h2>
        </CardTitle>
        <CardAction className="self-center">
          <div className="flex items-center gap-2 text-muted-foreground">
            {note ? <span className="text-xs">{note}</span> : null}
            <ChevronRight className="size-4" aria-hidden="true" />
          </div>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">{children}</CardContent>
    </Card>
  );
}
