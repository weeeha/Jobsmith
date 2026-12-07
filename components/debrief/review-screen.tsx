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
            <Button variant="destructive" disabled={pending} onClick={confirm}>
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

export function ReviewScreen(props: ReviewScreenProps): React.ReactElement {
  const router = useRouter();
  const announce = useAnnounce();
  const [overrides, setOverrides] = React.useState<Record<string, SuggestionStatus>>({});
  const [busy, setBusy] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<SuggestionView | null>(null);
  const [banner, setBanner] = React.useState<Banner | null>(null);
  const [, startTransition] = React.useTransition();
  const bannerRef = React.useRef<HTMLDivElement>(null);

  const all = props.groups.flatMap((g) => g.rows);
  const statusOf = (row: ReviewRow) => overrides[row.view.id] ?? row.view.status;
  const unapplied = all.filter((r) => !r.view.applied);
  const accepted = unapplied.filter((r) => statusOf(r) === "accepted").length;
  const open = unapplied.filter((r) => statusOf(r) === "pending").length;
  const appliedCount = all.length - unapplied.length;
  const shownBanner: Banner | null =
    banner ?? (appliedCount > 0 && unapplied.length === 0 ? { title: R.appliedTitle(appliedCount), summary: "" } : null);

  React.useEffect(() => {
    if (banner) bannerRef.current?.focus();
  }, [banner]);

  function run(key: string, work: () => Promise<{ ok: boolean; message?: string }>, undo: () => void) {
    setBusy(key);
    startTransition(async () => {
      try {
        const result = await work();
        if (!result.ok) {
          undo();
          toast.error(result.message ?? "");
          return;
        }
        router.refresh();
      } finally {
        setBusy(null);
      }
    });
  }

  function decide(row: ReviewRow, decision: "accept" | "reject") {
    const current = statusOf(row);
    const target: SuggestionStatus = decision === "accept" ? "accepted" : "rejected";
    // Pressing the pressed button again takes the decision back.
    const action = current === target ? "reset" : decision;
    const next: SuggestionStatus = action === "reset" ? "pending" : target;
    setOverrides((o) => ({ ...o, [row.view.id]: next }));
    run(
      row.view.id,
      async () => {
        const r = await decideSuggestionAction(props.debriefId, row.view.id, action);
        return r.ok ? { ok: true } : { ok: false, message: r.message };
      },
      () => setOverrides((o) => ({ ...o, [row.view.id]: current })),
    );
  }

  function acceptAll(group: ReviewGroup) {
    const before = Object.fromEntries(group.rows.map((r) => [r.view.id, statusOf(r)]));
    setOverrides((o) => ({
      ...o,
      ...Object.fromEntries(group.rows.filter((r) => statusOf(r) === "pending").map((r) => [r.view.id, "accepted" as const])),
    }));
    run(
      `group:${group.kind}`,
      async () => {
        const r = await acceptGroupAction(props.debriefId, group.kind);
        return r.ok ? { ok: true } : { ok: false, message: r.message };
      },
      () => setOverrides((o) => ({ ...o, ...before })),
    );
  }

  function apply() {
    setBusy("apply");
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
        setBusy(null);
      }
    });
  }

  function movedLabel(): string | null {
    const row = props.groups.find((g) => g.kind === "pipeline")?.rows.find((r) => statusOf(r) === "accepted");
    const payload = row ? ((row.view.edited ?? row.view.payload) as { kind?: string | null }) : null;
    return payload?.kind ? (props.stageLabels[payload.kind] ?? null) : null;
  }

  function done() {
    setBusy("done");
    startTransition(async () => {
      try {
        const result = await markReviewedAction(props.debriefId);
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        router.push(`/jobs/${props.slug}?tab=prep`);
      } finally {
        setBusy(null);
      }
    });
  }

  const empty = all.length === 0;

  return (
    <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_15rem] lg:items-start lg:gap-10">
      <div className="flex min-w-0 flex-col gap-6">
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
                <p className="text-base font-medium text-foreground">{shownBanner.title}</p>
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
                      <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={() => acceptAll(group)}>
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
                        busy={busy === row.view.id || busy === "apply"}
                        onDecide={(d) => decide(row, d)}
                        onEdit={() => setEditing(row.view)}
                      />
                    ))}
                  </ul>
                </section>
              );
            })}
            {unapplied.length > 0 ? (
              <ApplyBar accepted={accepted} open={open} canApply={props.stage !== null} busy={busy !== null} onApply={apply} onDone={done} />
            ) : null}
          </>
        )}
      </div>

      <aside className="order-first lg:order-none">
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
          if (editing) setOverrides((o) => ({ ...o, [editing.id]: "accepted" }));
          setEditing(null);
          router.refresh();
        }}
      />
    </div>
  );
}
