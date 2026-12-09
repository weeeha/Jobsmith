"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  acceptGroupAction,
  applyDebriefAction,
  decideSuggestionAction,
  deleteDebriefAction,
  markReviewedAction,
  setDebriefStageAction,
} from "@/app/(app)/jobs/[slug]/debrief/actions";
import { EditSuggestionDialog, type EditContext } from "@/components/debrief/edit-suggestion-dialog";
import { SuggestionRow } from "@/components/debrief/suggestion-row";
import { useAnnounce } from "@/components/live-announcer";
import { LocalTime } from "@/components/local-time";
import { NativeSelect } from "@/components/native-select";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DEBRIEF_COPY } from "@/lib/debrief/copy";
import type { SuggestionView } from "@/lib/debrief/review";
import type { SuggestionKind, SuggestionStatus } from "@/lib/debrief/values";
import { appliedSummary, appliedTotal, type RowModel } from "@/lib/debrief/view";
import { cn } from "@/lib/utils";

const R = DEBRIEF_COPY.review;

export type ReviewRow = { view: SuggestionView; model: RowModel };
export type ReviewGroup = { kind: SuggestionKind; title: string; help: string; rows: ReviewRow[] };

export type ReviewScreenProps = {
  debriefId: string;
  slug: string;
  stage: { id: string; label: string } | null;
  stageOptions: { id: string; label: string }[];
  occurredAt: string;
  ratingLine: string | null;
  sourceLabel: string;
  documentLabel: string;
  groups: ReviewGroup[];
  editCtx: EditContext;
  stageLabels: Record<string, string>;
  note: string | null;
};

type Banner = { title: string; summary: string };

function KeyLegend() {
  const kbd = "rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground";
  return (
    <p className="hidden text-sm text-muted-foreground md:block">
      {R.onFocusedRow} <kbd className={kbd}>A</kbd> {R.accepts} <kbd className={kbd}>R</kbd> {R.rejects}{" "}
      <kbd className={kbd}>E</kbd> {R.edits}
    </p>
  );
}

function AsideItem(props: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm text-muted-foreground">{props.label}</dt>
      <dd className="text-sm text-foreground">{props.children}</dd>
    </div>
  );
}

function StagePicker(props: { debriefId: string; options: { id: string; label: string }[]; onSaved(): void }) {
  const [stageId, setStageId] = React.useState(props.options[0]?.id ?? "");
  const [pending, startTransition] = React.useTransition();
  const id = React.useId();

  function save() {
    startTransition(async () => {
      const result = await setDebriefStageAction(props.debriefId, stageId);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      props.onSaved();
    });
  }

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3 rounded-lg border border-status-action-border bg-status-action-soft p-4">
      <h2 id={`${id}-title`} className="text-base font-medium text-foreground">
        {DEBRIEF_COPY.entry.whichInterview}
      </h2>
      <p className="text-sm text-muted-foreground">{R.noStageBody}</p>
      {props.options.length === 0 ? (
        <p className="text-sm text-foreground">{DEBRIEF_COPY.entry.noStages}</p>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-select`} className="text-sm font-medium text-foreground">
              {DEBRIEF_COPY.entry.interview}
            </label>
            <NativeSelect id={`${id}-select`} value={stageId} onChange={(e) => setStageId(e.target.value)} className="w-full sm:w-64">
              {props.options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <Button type="button" onClick={save} disabled={pending || stageId === ""}>
            {R.pickInterview}
          </Button>
        </div>
      )}
    </section>
  );
}

export function DeleteDebriefButton(props: { debriefId: string }): React.ReactElement {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();

  function confirm() {
    startTransition(async () => {
      const result = await deleteDebriefAction(props.debriefId);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setOpen(false);
      toast.success(R.deleted);
      router.push(`/jobs/${result.data.slug}?tab=prep`);
    });
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <Trash2 aria-hidden="true" />
        {R.deleteTitle}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{R.deleteTitle}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{R.deleteBody}</p>
          <DialogFooter>
            {/* The lighter dark tint keeps the red label at AA contrast, as the
                revoke-token dialog does. */}
            <Button
              variant="destructive"
              disabled={pending}
              onClick={confirm}
              className="dark:bg-destructive/10 dark:hover:bg-destructive/15"
            >
              {R.deleteButton}
            </Button>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {R.cancel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ApplyBar(props: {
  accepted: number;
  open: number;
  canApply: boolean;
  busy: boolean;
  onApply(): void;
  onDone(): void;
}): React.ReactElement {
  return (
    <div className="sticky bottom-16 z-20 -mx-4 flex flex-col gap-2 border-t border-border bg-background px-4 pt-3 pb-3 sm:-mx-6 sm:flex-row sm:items-center sm:px-6 md:bottom-0">
      <p className="text-sm text-muted-foreground sm:mr-auto" aria-live="polite">
        {R.tally(props.accepted, props.open)}
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" variant="outline" onClick={props.onDone} disabled={props.busy}>
          {R.doneReviewing}
        </Button>
        <Button type="button" onClick={props.onApply} disabled={!props.canApply || props.busy || props.accepted === 0}>
          {R.applyLabel(props.accepted)}
        </Button>
      </div>
    </div>
  );
}

// An optimistic status. It holds while the row has requests in flight and
// until the server sends a new view of the row after the last one finished;
// from then on the server's status wins.
type Override = { status: SuggestionStatus; settledOn: SuggestionView | null };

export function ReviewScreen(props: ReviewScreenProps): React.ReactElement {
  const router = useRouter();
  const announce = useAnnounce();
  const [overrides, setOverrides] = React.useState<Record<string, Override>>({});
  // Apply and Done reviewing lock the rows; a row's own decisions do not, so
  // r then a in quick succession both count (the server runs them in order).
  const [busyKeys, setBusyKeys] = React.useState<ReadonlySet<string>>(() => new Set());
  const [editing, setEditing] = React.useState<SuggestionView | null>(null);
  const [banner, setBanner] = React.useState<Banner | null>(null);
  const [, startTransition] = React.useTransition();
  const bannerRef = React.useRef<HTMLDivElement>(null);
  const inFlight = React.useRef(new Map<string, number>());
  const latestViews = React.useRef(new Map<string, SuggestionView>());

  const all = props.groups.flatMap((g) => g.rows);
  React.useEffect(() => {
    latestViews.current = new Map(all.map((r) => [r.view.id, r.view]));
  });
  const statusOf = (row: ReviewRow): SuggestionStatus => {
    const o = overrides[row.view.id];
    return o && (o.settledOn === null || o.settledOn === row.view) ? o.status : row.view.status;
  };
  const anyBusy = busyKeys.size > 0;
  const rowsLocked = busyKeys.has("apply") || busyKeys.has("done");
  const setBusy = (key: string, on: boolean) =>
    setBusyKeys((keys) => {
      const next = new Set(keys);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });

  // Sets optimistic statuses for rows about to be saved and returns the undo,
  // which only reverts rows whose override is still the one set here.
  function optimistic(rows: ReviewRow[], status: SuggestionStatus): { undo(): void; settle(): void } {
    const set: Record<string, Override> = Object.fromEntries(rows.map((r) => [r.view.id, { status, settledOn: null }]));
    const before = Object.fromEntries(rows.map((r) => [r.view.id, overrides[r.view.id]]));
    for (const r of rows) inFlight.current.set(r.view.id, (inFlight.current.get(r.view.id) ?? 0) + 1);
    setOverrides((o) => ({ ...o, ...set }));
    return {
      undo: () =>
        setOverrides((o) => {
          const next = { ...o };
          for (const r of rows) {
            if (next[r.view.id] !== set[r.view.id]) continue;
            const prev = before[r.view.id];
            if (prev) next[r.view.id] = prev;
            else delete next[r.view.id];
          }
          return next;
        }),
      settle: () => {
        const done: string[] = [];
        for (const r of rows) {
          const left = (inFlight.current.get(r.view.id) ?? 1) - 1;
          if (left > 0) inFlight.current.set(r.view.id, left);
          else {
            inFlight.current.delete(r.view.id);
            done.push(r.view.id);
          }
        }
        setOverrides((o) => {
          const next = { ...o };
          for (const id of done) if (next[id]) next[id] = { ...next[id], settledOn: latestViews.current.get(id) ?? null };
          return next;
        });
      },
    };
  }
  const unapplied = all.filter((r) => !r.view.applied);
  const accepted = unapplied.filter((r) => statusOf(r) === "accepted").length;
  const open = unapplied.filter((r) => statusOf(r) === "pending").length;
  const appliedCount = all.length - unapplied.length;
  const shownBanner: Banner | null =
    banner ?? (appliedCount > 0 && unapplied.length === 0 ? { title: R.appliedTitle(appliedCount), summary: "" } : null);

  React.useEffect(() => {
    if (banner) bannerRef.current?.focus();
  }, [banner]);

  function run(
    work: () => Promise<{ ok: boolean; message?: string }>,
    handle: { undo(): void; settle(): void },
    key?: string,
  ) {
    if (key) setBusy(key, true);
    startTransition(async () => {
      try {
        const result = await work();
        if (!result.ok) {
          handle.undo();
          toast.error(result.message ?? "");
          return;
        }
        router.refresh();
      } finally {
        handle.settle();
        if (key) setBusy(key, false);
      }
    });
  }

  function decide(row: ReviewRow, decision: "accept" | "reject") {
    const current = statusOf(row);
    const target: SuggestionStatus = decision === "accept" ? "accepted" : "rejected";
    // Pressing the pressed button again takes the decision back.
    const action = current === target ? "reset" : decision;
    const next: SuggestionStatus = action === "reset" ? "pending" : target;
    run(async () => {
      const r = await decideSuggestionAction(props.debriefId, row.view.id, action);
      return r.ok ? { ok: true } : { ok: false, message: r.message };
    }, optimistic([row], next));
  }

  function acceptAll(group: ReviewGroup) {
    const rows = group.rows.filter((r) => !r.view.applied && statusOf(r) === "pending");
    run(
      async () => {
        const r = await acceptGroupAction(props.debriefId, group.kind);
        return r.ok ? { ok: true } : { ok: false, message: r.message };
      },
      optimistic(rows, "accepted"),
      `group:${group.kind}`,
    );
  }

  function apply() {
    setBusy("apply", true);
    startTransition(async () => {
      try {
        const result = await applyDebriefAction(props.debriefId);
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        const total = appliedTotal(result.data.counts);
        const movedTo = result.data.counts.moves > 0 ? movedLabel() : null;
        setBanner({
          title: R.appliedTitle(total),
          summary: appliedSummary(result.data.counts, result.data.nextActionSet, movedTo),
        });
        announce(R.appliedAnnouncement(total));
        const skipped = result.data.skipped;
        if (skipped.length > 0) toast(R.skippedToast(total, skipped.length, skipped[0].reason));
        router.refresh();
      } finally {
        setBusy("apply", false);
      }
    });
  }

  function movedLabel(): string | null {
    const row = props.groups.find((g) => g.kind === "pipeline")?.rows.find((r) => statusOf(r) === "accepted");
    const payload = row ? ((row.view.edited ?? row.view.payload) as { kind?: string | null }) : null;
    return payload?.kind ? (props.stageLabels[payload.kind] ?? null) : null;
  }

  function done() {
    setBusy("done", true);
    startTransition(async () => {
      try {
        const result = await markReviewedAction(props.debriefId);
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        router.push(`/jobs/${props.slug}?tab=prep`);
      } finally {
        setBusy("done", false);
      }
    });
  }

  const empty = all.length === 0;

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-10">
      <div className="flex min-w-0 flex-col gap-6 lg:flex-1">
        {props.stage === null ? (
          <StagePicker debriefId={props.debriefId} options={props.stageOptions} onSaved={() => router.refresh()} />
        ) : null}

        {shownBanner ? (
          <div
            ref={bannerRef}
            tabIndex={-1}
            className="flex flex-col gap-2 rounded-lg border border-status-approved-border bg-status-approved-soft p-4 outline-none sm:flex-row sm:items-center"
          >
            <div className="flex flex-1 items-start gap-2">
              <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-status-approved" />
              <div className="flex flex-col gap-0.5">
                <h2 className="text-base font-medium text-foreground">{shownBanner.title}</h2>
                {shownBanner.summary ? <p className="text-sm text-muted-foreground">{shownBanner.summary}</p> : null}
              </div>
            </div>
            <Link href={`/jobs/${props.slug}?tab=prep`} className={buttonVariants({ variant: "outline" })}>
              {R.seePrep}
            </Link>
          </div>
        ) : null}

        {empty ? (
          <section className="flex flex-col gap-3 rounded-lg border border-border p-6">
            <h2 className="text-base font-medium text-foreground">{R.emptyTitle}</h2>
            <p className="text-sm text-muted-foreground">{R.emptyBody}</p>
            <Link
              href={`/jobs/${props.slug}/debrief/new${props.stage ? `?stage=${props.stage.id}` : ""}`}
              className={cn(buttonVariants({ variant: "outline" }), "self-start")}
            >
              {R.fillQuickForm}
            </Link>
            {props.note ? (
              <div className="flex flex-col gap-1">
                <h3 className="text-sm font-medium text-foreground">{DEBRIEF_COPY.entry.transcript}</h3>
                <p className="max-h-80 overflow-auto rounded-md bg-muted p-3 text-sm whitespace-pre-wrap text-foreground">{props.note}</p>
              </div>
            ) : null}
          </section>
        ) : (
          <>
            <div className="flex flex-col gap-1">
              <p className="text-sm text-foreground">{R.nothingChanges}</p>
              <KeyLegend />
            </div>
            {props.groups.map((group) => {
              const pendingInGroup = group.rows.some((r) => !r.view.applied && statusOf(r) === "pending");
              return (
                <section key={group.kind} aria-labelledby={`group-${group.kind}`} className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
                    <div className="flex flex-1 flex-col gap-0.5">
                      <h2 id={`group-${group.kind}`} className="text-base font-medium text-foreground">
                        {group.title} <span className="text-muted-foreground">{group.rows.length}</span>
                      </h2>
                      <p className="text-sm text-muted-foreground">{group.help}</p>
                    </div>
                    {pendingInGroup && props.stage ? (
                      <Button type="button" variant="ghost" size="sm" disabled={anyBusy} onClick={() => acceptAll(group)}>
                        {R.acceptAll}
                      </Button>
                    ) : null}
                  </div>
                  <ul className="rounded-lg border border-border">
                    {group.rows.map((row) => (
                      <SuggestionRow
                        key={row.view.id}
                        model={row.model}
                        status={statusOf(row)}
                        applied={row.view.applied}
                        busy={rowsLocked}
                        onDecide={(d) => decide(row, d)}
                        onEdit={() => setEditing(row.view)}
                      />
                    ))}
                  </ul>
                </section>
              );
            })}
            {unapplied.length > 0 ? (
              <ApplyBar accepted={accepted} open={open} canApply={props.stage !== null} busy={anyBusy} onApply={apply} onDone={done} />
            ) : null}
          </>
        )}
      </div>

      <aside className="order-first lg:order-none lg:w-60 lg:shrink-0">
        <dl className="flex flex-col gap-4 rounded-lg border border-border p-4 lg:border-0 lg:p-0">
          <AsideItem label={DEBRIEF_COPY.entry.interview}>
            {props.stage ? <span className="block">{props.stage.label}</span> : null}
            <LocalTime value={props.occurredAt} mode="datetime" />
          </AsideItem>
          {props.ratingLine ? <AsideItem label={R.howItWent}>{props.ratingLine}</AsideItem> : null}
          <AsideItem label={R.from}>{props.sourceLabel}</AsideItem>
          <AsideItem label={R.document}>{props.documentLabel}</AsideItem>
        </dl>
      </aside>

      <EditSuggestionDialog
        debriefId={props.debriefId}
        row={editing}
        ctx={props.editCtx}
        onClose={() => setEditing(null)}
        onSaved={() => {
          // The edit is saved and accepted; the refresh brings the server's view.
          if (editing) setOverrides((o) => ({ ...o, [editing.id]: { status: "accepted", settledOn: latestViews.current.get(editing.id) ?? null } }));
          setEditing(null);
          router.refresh();
        }}
      />
    </div>
  );
}
