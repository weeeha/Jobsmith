"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import {
  acceptCharactersAction,
  redoCharacterAction,
  removeCharacterAction,
} from "@/app/(app)/settings/character/actions";
import { Button } from "@/components/ui/button";
import type { CharacterFamily } from "@/lib/illustrate/values";

export type SheetView = {
  family: CharacterFamily;
  label: string;
  note: string | null;
  status: "pending" | "done" | "failed" | null;
  /** Pending for over 10 minutes: its run is dead, so Redo is offered. */
  stale: boolean;
  /** When the current run began, in milliseconds. */
  startedAt: number | null;
  version: number | null;
};

interface CharacterPanelProps {
  sheets: SheetView[];
  hasPhoto: boolean;
  accepted: boolean;
}

const POLL_EVERY_MS = 3_000;
const POLL_LIMIT = 120;

function Sheet({
  sheet,
  canRedo,
  onRedo,
  busy,
  gaveUp,
}: {
  sheet: SheetView;
  canRedo: boolean;
  onRedo: () => void;
  busy: boolean;
  gaveUp: boolean;
}) {
  const [broken, setBroken] = React.useState(false);
  const showImage = sheet.status === "done" && sheet.version !== null && !broken;
  return (
    <figure className="flex flex-col gap-2" data-testid={`sheet-${sheet.family}`} data-status={sheet.status ?? "none"}>
      <div className="flex aspect-3/2 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
        {showImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/settings/character/image?family=${sheet.family}&v=${sheet.version}`}
            alt={`Your character in the ${sheet.label} style`}
            className="size-full object-contain"
            onError={() => setBroken(true)}
          />
        ) : (
          <p className="px-3 text-center text-sm text-muted-foreground" role="status">
            {sheet.status === "pending"
              ? gaveUp
                ? "Still drawing. Reload to check again."
                : "Drawing"
              : "This drawing did not work."}
          </p>
        )}
      </div>
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex flex-col">
          <span className="text-sm font-medium">{sheet.label}</span>
          {sheet.note ? <span className="text-xs text-muted-foreground">{sheet.note}</span> : null}
        </span>
        {canRedo && (sheet.status !== "pending" || sheet.stale) ? (
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onRedo}>
            Redo
            <span className="sr-only"> {sheet.label}</span>
          </Button>
        ) : null}
      </figcaption>
    </figure>
  );
}

/**
 * The four sheets with Redo, Use these and Remove my character. While any
 * sheet is drawing, the page refreshes every few seconds until it is done.
 */
export function CharacterPanel({ sheets, hasPhoto, accepted }: CharacterPanelProps) {
  const { refresh } = useRouter();
  const [busy, startTransition] = React.useTransition();
  // Names each run in flight, so polling restarts for a redo and "gave up"
  // belongs to one set of runs.
  const pendingKey = sheets
    .filter((sheet) => sheet.status === "pending")
    .map((sheet) => `${sheet.family}@${sheet.startedAt}`)
    .join(",");
  const anyPending = pendingKey !== "";
  const [gaveUpOn, setGaveUpOn] = React.useState<string | null>(null);
  const gaveUp = gaveUpOn === pendingKey;
  const allDone = sheets.every((sheet) => sheet.status === "done");

  React.useEffect(() => {
    if (!anyPending) return;
    let ticks = 0;
    const timer = setInterval(() => {
      ticks += 1;
      if (ticks > POLL_LIMIT) {
        clearInterval(timer);
        setGaveUpOn(pendingKey);
        return;
      }
      refresh();
    }, POLL_EVERY_MS);
    return () => clearInterval(timer);
  }, [anyPending, pendingKey, refresh]);

  function run(action: () => Promise<{ ok: boolean; message?: string }>, failure: string) {
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) toast.error(result.message ?? failure);
        refresh();
      } catch (error) {
        console.error("character action failed", error);
        toast.error(failure);
      }
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2" data-testid="character-sheets">
        {sheets.map((sheet) => (
          <Sheet
            key={sheet.family}
            sheet={sheet}
            canRedo={hasPhoto && !accepted}
            busy={busy}
            gaveUp={gaveUp}
            onRedo={() => run(() => redoCharacterAction(sheet.family), "Could not redo that drawing. Try again.")}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {accepted ? null : (
          <Button
            type="button"
            disabled={!allDone || busy}
            onClick={() => run(() => acceptCharactersAction(), "Could not save your character. Try again.")}
          >
            Use these
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => run(() => removeCharacterAction(), "Could not remove your character. Try again.")}
        >
          Remove my character
        </Button>
      </div>
      <p className="max-w-prose text-sm text-muted-foreground" data-testid="character-remove-note">
        Job pictures already drawn are kept. You can redraw them from each job.
      </p>
    </div>
  );
}
