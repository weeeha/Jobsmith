"use client";

import * as React from "react";

import { editSuggestionAction } from "@/app/(app)/jobs/[slug]/debrief/actions";
import { ChoiceChips } from "@/components/debrief/choice-chips";
import { NativeSelect } from "@/components/native-select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DEBRIEF_COPY } from "@/lib/debrief/copy";
import { questionGroup, type BankOption, type BankQuestion } from "@/lib/debrief/entry";
import type {
  AskedPayload,
  FollowUpPayload,
  LibraryPayload,
  OutcomePayload,
  PipelinePayload,
  SuggestionPayload,
} from "@/lib/debrief/payload";
import type { SuggestionView } from "@/lib/debrief/review";
import { effectivePayload, MARK_WORDS } from "@/lib/debrief/view";
import { ASK_OUTCOMES, type MarkLevel } from "@/lib/debrief/values";
import { CLOSED_REASONS } from "@/lib/pipeline/values";

const R = DEBRIEF_COPY.review;
const NOT_IN_BANK = "";
const LEAVE = "";

export type EditContext = {
  questions: BankQuestion[];
  banks: BankOption[];
  // Kinds the job can move to, with this job's own label for each.
  moveTargets: { kind: string; label: string }[];
  defaultBankKey: string | null;
};

function Field(props: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={props.id} className="text-sm font-medium text-foreground">
        {props.label}
      </label>
      {props.children}
    </div>
  );
}

function AskedFields(props: { draft: AskedPayload; set(next: AskedPayload): void; ctx: EditContext; id: string }) {
  const { draft, set, ctx, id } = props;
  const matchKey = draft.match?.questionKey ?? NOT_IN_BANK;
  const byBank = new Map<string, BankQuestion[]>();
  for (const q of ctx.questions) byBank.set(questionGroup(q), [...(byBank.get(questionGroup(q)) ?? []), q]);

  function pickMatch(key: string) {
    const q = ctx.questions.find((x) => x.questionKey === key);
    if (!q) {
      set({
        ...draft,
        match: null,
        markTo: null,
        newQuestion: draft.newQuestion ?? {
          question: draft.askedText,
          spine: null,
          say: null,
          bankKey: ctx.defaultBankKey ?? ctx.banks[0]?.key ?? "",
        },
      });
      return;
    }
    set({
      ...draft,
      match: { questionKey: q.questionKey, artifactKey: q.bankKey, number: q.number, questionText: q.question, similarity: 1 },
      newQuestion: null,
    });
  }

  return (
    <>
      <Field id={`${id}-asked`} label={R.askedLabel}>
        <Textarea id={`${id}-asked`} rows={2} value={draft.askedText} onChange={(e) => set({ ...draft, askedText: e.target.value })} />
      </Field>
      <ChoiceChips
        legend={R.outcomeLabel}
        name={`${id}-outcome`}
        choices={ASK_OUTCOMES.map((o) => ({ value: o, label: R.outcomes[o] }))}
        value={draft.outcome}
        onChange={(outcome) => set({ ...draft, outcome })}
      />
      <Field id={`${id}-match`} label={R.matchLabel}>
        <NativeSelect id={`${id}-match`} value={matchKey} onChange={(e) => pickMatch(e.target.value)} className="w-full">
          <option value={NOT_IN_BANK}>{R.notInBankOption}</option>
          {[...byBank.entries()].map(([group, qs]) => (
            <optgroup key={group} label={group}>
              {qs.map((q) => (
                <option key={q.questionKey} value={q.questionKey}>
                  {q.number !== null ? `${q.number}. ${q.question}` : q.question}
                </option>
              ))}
            </optgroup>
          ))}
        </NativeSelect>
      </Field>
      {draft.match ? (
        <Field id={`${id}-mark`} label={R.markLabel}>
          <NativeSelect
            id={`${id}-mark`}
            value={draft.markTo ?? LEAVE}
            onChange={(e) => set({ ...draft, markTo: e.target.value === LEAVE ? null : (e.target.value as MarkLevel) })}
            className="w-full sm:max-w-xs"
          >
            <option value={LEAVE}>{R.leaveMark}</option>
            {(Object.keys(MARK_WORDS) as MarkLevel[]).map((level) => (
              <option key={level} value={level}>
                {MARK_WORDS[level]}
              </option>
            ))}
          </NativeSelect>
        </Field>
      ) : draft.newQuestion ? (
        <>
          <Field id={`${id}-nq`} label={R.newQuestionText}>
            <Textarea
              id={`${id}-nq`}
              rows={2}
              value={draft.newQuestion.question}
              onChange={(e) => set({ ...draft, newQuestion: { ...draft.newQuestion!, question: e.target.value } })}
            />
          </Field>
          <Field id={`${id}-spine`} label={R.spine}>
            <Input
              id={`${id}-spine`}
              value={draft.newQuestion.spine ?? ""}
              onChange={(e) => set({ ...draft, newQuestion: { ...draft.newQuestion!, spine: e.target.value || null } })}
            />
          </Field>
          <Field id={`${id}-say`} label={R.say}>
            <Textarea
              id={`${id}-say`}
              rows={3}
              value={draft.newQuestion.say ?? ""}
              onChange={(e) => set({ ...draft, newQuestion: { ...draft.newQuestion!, say: e.target.value || null } })}
            />
          </Field>
          {ctx.banks.length > 0 ? (
            <Field id={`${id}-bank`} label={R.bank}>
              <NativeSelect
                id={`${id}-bank`}
                value={draft.newQuestion.bankKey}
                onChange={(e) => set({ ...draft, newQuestion: { ...draft.newQuestion!, bankKey: e.target.value } })}
                className="w-full"
              >
                {ctx.banks.map((b) => (
                  <option key={b.key} value={b.key}>
                    {b.title}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          ) : null}
        </>
      ) : null}
    </>
  );
}

function LibraryFields(props: { draft: LibraryPayload; set(next: LibraryPayload): void; id: string }) {
  const { draft, set, id } = props;
  return (
    <>
      <Field id={`${id}-title`} label={R.titleLabel}>
        <Input id={`${id}-title`} value={draft.title} onChange={(e) => set({ ...draft, title: e.target.value })} />
      </Field>
      <Field id={`${id}-body`} label={R.bodyLabel}>
        <Textarea id={`${id}-body`} rows={6} value={draft.bodyMd} onChange={(e) => set({ ...draft, bodyMd: e.target.value })} />
      </Field>
    </>
  );
}

function FollowUpFields(props: { draft: FollowUpPayload; set(next: FollowUpPayload): void; id: string }) {
  const { draft, set, id } = props;
  return (
    <>
      <Field id={`${id}-text`} label={R.followUpText}>
        <Input id={`${id}-text`} value={draft.text} onChange={(e) => set({ ...draft, text: e.target.value })} />
      </Field>
      <Field id={`${id}-due`} label={R.dueOn}>
        <Input
          id={`${id}-due`}
          type="date"
          value={draft.dueOn ?? ""}
          onChange={(e) => set({ ...draft, dueOn: e.target.value || null })}
          className="sm:max-w-xs"
        />
      </Field>
    </>
  );
}

function OutcomeFields(props: { draft: OutcomePayload; set(next: OutcomePayload): void; id: string }) {
  const { draft, set, id } = props;
  return (
    <>
      <ChoiceChips
        legend={R.rating}
        name={`${id}-rating`}
        choices={DEBRIEF_COPY.entry.ratings.map((label, i) => ({ value: String(i + 1), label }))}
        value={draft.rating === null ? null : String(draft.rating)}
        onChange={(v) => set({ ...draft, rating: Number(v) })}
      />
      <Field id={`${id}-summary`} label={R.summary}>
        <Textarea id={`${id}-summary`} rows={5} value={draft.summaryMd} onChange={(e) => set({ ...draft, summaryMd: e.target.value })} />
      </Field>
    </>
  );
}

function PipelineFields(props: { draft: PipelinePayload; set(next: PipelinePayload): void; ctx: EditContext; id: string }) {
  const { draft, set, ctx, id } = props;
  if (draft.action === "close") {
    return (
      <Field id={`${id}-reason`} label={R.closeLabel}>
        <NativeSelect
          id={`${id}-reason`}
          value={draft.reason ?? CLOSED_REASONS[0]}
          onChange={(e) => set({ ...draft, reason: e.target.value as PipelinePayload["reason"] })}
          className="w-full sm:max-w-xs"
        >
          {CLOSED_REASONS.map((r) => (
            <option key={r} value={r}>
              {R.closeReasons[r] ?? r}
            </option>
          ))}
        </NativeSelect>
      </Field>
    );
  }
  return (
    <Field id={`${id}-kind`} label={R.stageLabel}>
      <NativeSelect
        id={`${id}-kind`}
        value={draft.kind ?? ""}
        onChange={(e) => set({ ...draft, kind: e.target.value as PipelinePayload["kind"] })}
        className="w-full sm:max-w-xs"
      >
        {ctx.moveTargets.map((t) => (
          <option key={t.kind} value={t.kind}>
            {t.label}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
}

// Edit one suggestion. Saving an edit also accepts it, as the server does.
export function EditSuggestionDialog(props: {
  debriefId: string;
  row: SuggestionView | null;
  ctx: EditContext;
  onClose(): void;
  onSaved(): void;
}): React.ReactElement {
  const id = React.useId();
  const [draft, setDraft] = React.useState<SuggestionPayload | null>(null);
  // Each failed save bumps the count, so the same message is focused again.
  const [error, setError] = React.useState<{ message: string; count: number } | null>(null);
  const [pending, startTransition] = React.useTransition();
  const errorRef = React.useRef<HTMLParagraphElement>(null);
  const row = props.row;

  // The message mounts with the error, so focus it after it renders.
  React.useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  // A new row opens with its own current payload; the edit wins over the proposal.
  const [openedFor, setOpenedFor] = React.useState<string | null>(null);
  if (row && openedFor !== row.id) {
    setOpenedFor(row.id);
    setDraft(structuredClone(effectivePayload<SuggestionPayload>(row)));
    setError(null);
  }
  if (!row && openedFor !== null) setOpenedFor(null);

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!row || !draft) return;
    startTransition(async () => {
      const result = await editSuggestionAction(props.debriefId, row.id, draft);
      if (!result.ok) {
        setError((e) => ({ message: result.message, count: (e?.count ?? 0) + 1 }));
        return;
      }
      props.onSaved();
    });
  }

  const set = (next: SuggestionPayload) => setDraft(next);

  return (
    <Dialog open={row !== null} onOpenChange={(open) => (open ? null : props.onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{R.editTitle}</DialogTitle>
        </DialogHeader>
        {row && draft ? (
          <form onSubmit={save} className="flex flex-col gap-4">
            {row.kind === "asked" ? <AskedFields draft={draft as AskedPayload} set={set} ctx={props.ctx} id={id} /> : null}
            {row.kind === "library" ? <LibraryFields draft={draft as LibraryPayload} set={set} id={id} /> : null}
            {row.kind === "follow_up" ? <FollowUpFields draft={draft as FollowUpPayload} set={set} id={id} /> : null}
            {row.kind === "outcome" ? <OutcomeFields draft={draft as OutcomePayload} set={set} id={id} /> : null}
            {row.kind === "pipeline" ? <PipelineFields draft={draft as PipelinePayload} set={set} ctx={props.ctx} id={id} /> : null}
            {error ? (
              <p ref={errorRef} tabIndex={-1} role="alert" className="text-sm text-destructive">
                {error.message}
              </p>
            ) : null}
            <DialogFooter>
              <Button type="submit" disabled={pending}>
                {pending ? DEBRIEF_COPY.entry.saving : R.save}
              </Button>
              <Button type="button" variant="outline" onClick={props.onClose}>
                {R.cancel}
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
