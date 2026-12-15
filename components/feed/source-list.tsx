"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import {
  checkNowSourceAction,
  deleteSourceAction,
  setSourceEnabledAction,
  setSourceIntervalAction,
  type SourceActionState,
} from "@/app/(app)/feed/sources/actions";
import { ROW_CLASS, ROW_HOVER_CLASS, STRETCHED_LINK_CLASS } from "@/components/card-actions";
import { useAnnounce } from "@/components/live-announcer";
import { NativeSelect } from "@/components/native-select";
import { RowActions } from "@/components/row-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import type { SourceRowView } from "@/lib/feed/sources-view";
import { PRESET_MIN_INTERVAL_HOURS, SCAN_INTERVALS } from "@/lib/feed/values";
import { cn } from "@/lib/utils";

function lastCheckLine(at: Date | null): string {
  if (!at) return "Not checked yet";
  return `Checked ${new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(at)}`;
}

export function SourceList({ rows }: { rows: SourceRowView[] }) {
  return (
    <ul className="flex flex-col divide-y divide-border">
      {rows.map((row) => (
        <SourceRow key={row.id} row={row} />
      ))}
    </ul>
  );
}

function SourceRow({ row }: { row: SourceRowView }) {
  const router = useRouter();
  const announce = useAnnounce();
  const [pending, startTransition] = React.useTransition();
  const [confirming, setConfirming] = React.useState(false);

  const run = (action: () => Promise<SourceActionState>) =>
    startTransition(async () => {
      const result = await action();
      if (result) announce(result.ok ? result.data.message : result.message);
      router.refresh();
    });

  const intervals = SCAN_INTERVALS.filter((h) => !row.preset || h >= PRESET_MIN_INTERVAL_HOURS);
  const facts = [row.kindLabel === row.label ? null : row.kindLabel, row.detail, `${row.listed} ${row.listed === 1 ? "role" : "roles"} listed`, lastCheckLine(row.lastCheck)]
    .filter(Boolean)
    .join(" · ");

  return (
    <li className={cn(ROW_CLASS, ROW_HOVER_CLASS, "flex flex-wrap items-center gap-x-4 gap-y-2 py-3")}>
      <div className="min-w-48 flex-1">
        <p className="text-sm font-medium">
          {/* The row opens Feed narrowed to this source. */}
          <Link href={`/feed?source=${row.id}`} className={STRETCHED_LINK_CLASS} aria-label={`Roles from ${row.label}`}>
            {row.label}
          </Link>
          {!row.enabled ? <span className="ml-2 text-xs text-muted-foreground">Paused</span> : null}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">{facts}</p>
        {row.healthLine ? <p className="mt-0.5 text-xs text-destructive">Last check failed: {row.healthLine}.</p> : null}
      </div>
      <RowActions
        label={`Actions for ${row.label}`}
        disabled={pending}
        menu={
          <>
            <DropdownMenuItem onClick={() => run(() => checkNowSourceAction(row.id))}>Check now</DropdownMenuItem>
            <DropdownMenuItem onClick={() => run(() => setSourceEnabledAction(row.id, !row.enabled))}>
              {row.enabled ? "Pause" : "Resume"}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setConfirming(true)}>Delete</DropdownMenuItem>
          </>
        }
      >
        <NativeSelect
          aria-label={`How often to check ${row.label}`}
          value={row.intervalHours}
          disabled={pending}
          onChange={(e) => run(() => setSourceIntervalAction(row.id, Number(e.target.value)))}
          className="h-8"
        >
          {intervals.map((h) => (
            <option key={h} value={h}>
              Every {h} h
            </option>
          ))}
        </NativeSelect>
        <Button type="button" size="sm" variant="outline" disabled={pending || !row.enabled} onClick={() => run(() => checkNowSourceAction(row.id))}>
          Check now
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(() => setSourceEnabledAction(row.id, !row.enabled))}>
          {row.enabled ? "Pause" : "Resume"}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setConfirming(true)}>
          {row.kind === "company" ? "Stop tracking" : "Delete"}
        </Button>
      </RowActions>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{row.kind === "company" ? `Stop tracking ${row.label}?` : "Delete this source and its roles?"}</DialogTitle>
            <DialogDescription>Roles already on your board stay.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={pending}
              onClick={() => {
                setConfirming(false);
                run(() => deleteSourceAction(row.id));
              }}
            >
              {row.kind === "company" ? "Stop tracking" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}
