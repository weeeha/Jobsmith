"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";

import { saveDebriefAction } from "@/app/(app)/jobs/[slug]/debrief/actions";
import { ChoiceChips } from "@/components/debrief/choice-chips";
import { NotesField } from "@/components/debrief/notes-field";
import { NativeSelect } from "@/components/native-select";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DEBRIEF_COPY } from "@/lib/debrief/copy";
import { questionGroup, type BankQuestion, type EntryStage } from "@/lib/debrief/entry";
import type { QuickForm as QuickFormValue } from "@/lib/debrief/render";
import { MAX_FOLLOW_UPS_FORM, type AskOutcome, type NextKind } from "@/lib/debrief/values";
import { submitFormData } from "@/lib/forms/submit";

const C = DEBRIEF_COPY.entry;
type Outcome = Exclude<AskOutcome, "unclear">;

type AskedItem = { id: string; text: string; origin: string | null; outcome: Outcome | null; said: string; typed: boolean };
type FollowUpItem = { id: string; text: string; dueOn: string };
type SaveState = Awaited<ReturnType<typeof saveDebriefAction>> | undefined;

const OUTCOMES = (["held", "wobbled", "missed"] as const).map((value) => ({ value, label: C.outcomes[value] }));
const NEXT_KINDS = (["next_round", "waiting", "rejected", "withdrawn"] as const).map((value) => ({
  value,
  label: C.nextOptions[value],
}));
const RATINGS = C.ratings.map((word, i) => {
  const [n, ...rest] = word.split(" ");
  return {
    value: String(i + 1),
    label: (
      <>
        <span className="text-muted-foreground">{n}</span>
        <span>{rest.join(" ")}</span>
      </>
    ),
  };
});

let counter = 0;
const nextId = () => `row-${++counter}`;

// Only what the user filled goes into the form; an untouched form is null,
// so a paste-only debrief saves as plain text.
export function formValue(input: {
  rating: number | null;
  asked: AskedItem[];
  followUps: FollowUpItem[];
  next: NextKind | null;
  nextText: string;
  anything: string;
}): QuickFormValue | null {
  const asked = input.asked
    .filter((a) => a.text.trim() !== "")
    .map((a) => ({ text: a.text, outcome: a.outcome ?? ("unclear" as const), why: null, said: a.said.trim() || null, spine: null }));
  const followUps = input.followUps
    .filter((f) => f.text.trim() !== "")
    .map((f) => ({ text: f.text, dueOn: f.dueOn === "" ? null : f.dueOn }));
  const next = input.next ? { kind: input.next, text: input.nextText.trim() } : null;
  const anything = input.anything.trim() || null;
  if (input.rating === null && asked.length === 0 && followUps.length === 0 && next === null && anything === null) return null;
  return { rating: input.rating, asked, followUps, next, anything };
}

export function QuickForm(props: {
  opportunityId: string;
  slug: string;
  stages: EntryStage[];
  stageId: string | null;
  questions: BankQuestion[];
}): React.ReactElement {
  const router = useRouter();
  const [stageId, setStageId] = React.useState(props.stageId ?? props.stages[0]?.id ?? "");
  const [rating, setRating] = React.useState<number | null>(null);
  const [asked, setAsked] = React.useState<AskedItem[]>([]);
  const [followUps, setFollowUps] = React.useState<FollowUpItem[]>([]);
  const [next, setNext] = React.useState<NextKind | null>(null);
  const [nextText, setNextText] = React.useState("");
  const [anything, setAnything] = React.useState("");
  const [text, setText] = React.useState("");
  const [pick, setPick] = React.useState("");
  // Counts empty submits, so a second one still moves focus to the message.
  const [emptyTries, setEmptyTries] = React.useState(0);
  const [mounted, setMounted] = React.useState(false);
  const emptyRef = React.useRef<HTMLParagraphElement>(null);
  const errorRef = React.useRef<HTMLParagraphElement>(null);

  const [state, dispatch, pending] = React.useActionState<SaveState, FormData>(
    saveDebriefAction.bind(null, props.opportunityId),
    undefined,
  );

  React.useEffect(() => {
    if (state?.ok) router.push(`/jobs/${state.data.slug}/debrief/${state.data.debriefId}`);
    else if (state?.ok === false) errorRef.current?.focus();
  }, [state, router]);

  React.useEffect(() => {
    if (emptyTries > 0) emptyRef.current?.focus();
  }, [emptyTries]);

  React.useEffect(() => {
    // Option dates use the browser's zone, known only after mount; the
    // server and first client render share the plain ISO date (as LocalTime).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  const dateOf = (d: Date) =>
    mounted ? new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" }).format(d) : d.toISOString().slice(0, 10);

  const stageLabel = props.stages.find((st) => st.id === stageId)?.label ?? "";
  const pickedKeys = new Set(asked.map((a) => a.text));

  function addPicked() {
    const q = pick === "" ? undefined : props.questions[Number(pick)];
    if (!q) return;
    setAsked((rows) => [
      ...rows,
      { id: nextId(), text: q.question, origin: `Question ${q.number} in ${q.bankTitle}`, outcome: null, said: "", typed: false },
    ]);
    setPick("");
  }

  function updateAsked(id: string, patch: Partial<AskedItem>) {
    setAsked((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  function updateFollowUp(id: string, patch: Partial<FollowUpItem>) {
    setFollowUps((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = formValue({ rating, asked, followUps, next, nextText, anything });
    if (form === null && text.trim() === "") {
      setEmptyTries((n) => n + 1);
      return;
    }
    setEmptyTries(0);
    submitFormData(event.currentTarget, dispatch, { form: form ? JSON.stringify(form) : "", stageId, text });
  }

  if (props.stages.length === 0) {
    return <p className="text-sm text-muted-foreground">{C.noStages}</p>;
  }

  const groups = [...new Set(props.questions.map(questionGroup))];

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-8" aria-label={C.title(stageLabel)}>
      <div className="flex flex-col gap-2">
        <label htmlFor="debrief-stage" className="text-sm font-medium text-foreground">
          {C.interview}
        </label>
        <NativeSelect id="debrief-stage" value={stageId} onChange={(e) => setStageId(e.target.value)} className="w-full sm:max-w-sm">
          {props.stages.map((st) => (
            <option key={st.id} value={st.id}>
              {st.label}, {st.scheduledAt ? dateOf(st.scheduledAt) : C.notScheduled}
            </option>
          ))}
        </NativeSelect>
      </div>

      <ChoiceChips
        legend={C.howItWent}
        name="rating"
        choices={RATINGS}
        value={rating === null ? null : String(rating)}
        onChange={(v) => setRating(Number(v))}
      />

      <section aria-labelledby="debrief-asked" className="flex flex-col gap-0">
        <h2 id="debrief-asked" className="border-b border-border pb-2 text-base font-semibold text-foreground">
          {C.questionsAsked}
        </h2>
        <ul className="flex flex-col">
          {asked.map((a) => (
            <li key={a.id} className="flex flex-col gap-3 border-b border-border py-4">
              <div className="flex items-start gap-3">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  {a.typed ? (
                    <>
                      <label htmlFor={`${a.id}-text`} className="text-sm font-medium text-foreground">
                        {C.whatTheyAsked}
                      </label>
                      <Input id={`${a.id}-text`} value={a.text} onChange={(e) => updateAsked(a.id, { text: e.target.value })} />
                    </>
                  ) : (
                    <>
                      <p className="text-base font-medium break-words text-foreground">{a.text}</p>
                      {a.origin ? <p className="text-sm text-muted-foreground">{a.origin}</p> : null}
                    </>
                  )}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={C.removeQuestion(a.text || C.whatTheyAsked)}
                  onClick={() => setAsked((rows) => rows.filter((r) => r.id !== a.id))}
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
              <ChoiceChips
                legend={`${C.howItWent}: ${a.text || C.whatTheyAsked}`}
                legendHidden
                name={`${a.id}-outcome`}
                choices={OUTCOMES}
                value={a.outcome}
                onChange={(v) => updateAsked(a.id, { outcome: v })}
              />
              <div className="flex flex-col gap-1">
                <label htmlFor={`${a.id}-said`} className="text-sm font-medium text-foreground">
                  {C.youSaid}
                </label>
                <Input id={`${a.id}-said`} value={a.said} onChange={(e) => updateAsked(a.id, { said: e.target.value })} />
              </div>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-end">
          {props.questions.length > 0 ? (
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <label htmlFor="debrief-pick" className="text-sm font-medium text-foreground">
                {C.pickQuestion}
              </label>
              <div className="flex gap-2">
                <NativeSelect id="debrief-pick" value={pick} onChange={(e) => setPick(e.target.value)} className="w-full min-w-0 flex-1">
                  <option value="">{C.pickQuestion}</option>
                  {groups.map((group) => (
                    <optgroup key={group} label={group}>
                      {props.questions.map((q, i) =>
                        questionGroup(q) === group ? (
                          <option key={i} value={String(i)} disabled={pickedKeys.has(q.question)}>
                            {q.number}. {q.question}
                          </option>
                        ) : null,
                      )}
                    </optgroup>
                  ))}
                </NativeSelect>
                <Button type="button" variant="outline" onClick={addPicked} disabled={pick === ""}>
                  {C.addFromBank}
                </Button>
              </div>
            </div>
          ) : (
            <p className="flex-1 text-sm text-muted-foreground">{C.noBank}</p>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setAsked((rows) => [...rows, { id: nextId(), text: "", origin: null, outcome: null, said: "", typed: true }])
            }
          >
            {C.addQuestion}
          </Button>
        </div>
      </section>

      <section aria-labelledby="debrief-follow-ups" className="flex flex-col gap-3">
        <h2 id="debrief-follow-ups" className="border-b border-border pb-2 text-base font-semibold text-foreground">
          {C.followUps}
        </h2>
        <ul className="flex flex-col gap-3">
          {followUps.map((f) => (
            <li key={f.id} className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <label htmlFor={`${f.id}-text`} className="text-sm font-medium text-foreground">
                  {C.whatYouPromised}
                </label>
                <Input id={`${f.id}-text`} value={f.text} onChange={(e) => updateFollowUp(f.id, { text: e.target.value })} />
              </div>
              <div className="flex items-end gap-2">
                <div className="flex flex-col gap-1">
                  <label htmlFor={`${f.id}-due`} className="text-sm font-medium text-foreground">
                    {C.due}
                  </label>
                  <Input id={`${f.id}-due`} type="date" value={f.dueOn} onChange={(e) => updateFollowUp(f.id, { dueOn: e.target.value })} />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={C.removeFollowUp(f.text)}
                  onClick={() => setFollowUps((rows) => rows.filter((r) => r.id !== f.id))}
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            className="w-fit"
            disabled={followUps.length >= MAX_FOLLOW_UPS_FORM}
            aria-describedby={followUps.length >= MAX_FOLLOW_UPS_FORM ? "debrief-follow-up-limit" : undefined}
            onClick={() => setFollowUps((rows) => [...rows, { id: nextId(), text: "", dueOn: "" }])}
          >
            {C.addFollowUp}
          </Button>
          {followUps.length >= MAX_FOLLOW_UPS_FORM ? (
            <p id="debrief-follow-up-limit" className="text-sm text-muted-foreground">
              {C.followUpLimit}
            </p>
          ) : null}
        </div>
      </section>

      <section aria-labelledby="debrief-next" className="flex flex-col gap-3">
        <h2 id="debrief-next" className="border-b border-border pb-2 text-base font-semibold text-foreground">
          {C.nextSteps}
        </h2>
        <ChoiceChips legend={C.nextSteps} legendHidden name="next" choices={NEXT_KINDS} value={next} onChange={(v) => setNext(v as NextKind)} />
        <div className="flex flex-col gap-1">
          <label htmlFor="debrief-next-text" className="text-sm font-medium text-foreground">
            {C.whatTheySaid}
          </label>
          <Input id="debrief-next-text" value={nextText} onChange={(e) => setNextText(e.target.value)} />
        </div>
      </section>

      <div className="flex flex-col gap-1">
        <label htmlFor="debrief-anything" className="text-sm font-medium text-foreground">
          {C.anythingElse}
        </label>
        <Textarea id="debrief-anything" rows={3} value={anything} onChange={(e) => setAnything(e.target.value)} />
      </div>

      <NotesField value={text} onChange={setText} />

      {emptyTries > 0 ? (
        <p ref={emptyRef} tabIndex={-1} role="alert" className="text-sm text-destructive outline-none">
          {C.emptySubmit}
        </p>
      ) : null}
      {state?.ok === false ? (
        <p ref={errorRef} tabIndex={-1} role="alert" className="text-sm text-destructive outline-none">
          {state.message}
        </p>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" disabled={pending}>
          {pending ? C.saving : C.save}
        </Button>
        <Link href={`/jobs/${props.slug}?tab=prep`} className={buttonVariants({ variant: "outline" })}>
          {C.cancel}
        </Link>
      </div>
    </form>
  );
}
