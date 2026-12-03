"use client";

import * as React from "react";
import Link from "next/link";

import { ChipField } from "@/components/chip-field";
import { useAnnounce } from "@/components/live-announcer";
import { SEGMENTED_GROUP_CLASS, SEGMENTED_ITEM_CLASS } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { submitViaTransition } from "@/lib/forms/submit";
import type { FormState } from "@/lib/forms/state";
import { WORK_MODE_LABELS } from "@/lib/pipeline/labels";
import { messageFor } from "@/lib/pipeline/messages";
import { WORK_MODES } from "@/lib/pipeline/values";
import type { Seniority } from "@/lib/preferences/schema";
import type { ResumeSuggestions } from "@/lib/onboarding/draft-types";
import { WELCOME_PATH } from "@/lib/onboarding/welcome";

/**
 * Step 2 when the resume was skipped: the jobs the user is after. The same four
 * lists the review step suggests from a resume, here typed or picked by hand,
 * so the feed and the fit score have something to match on from day one.
 */
export function JobsStep({
  initial,
  levels,
  action,
  onSkip,
}: {
  initial: ResumeSuggestions;
  levels: { value: Seniority; label: string }[];
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  onSkip: () => Promise<void>;
}) {
  const announce = useAnnounce();
  const baseId = React.useId();
  const [state, formAction, pending] = React.useActionState<FormState, FormData>(action, undefined);
  const [seniority, setSeniority] = React.useState<string[]>(initial.seniority);
  const [workModes, setWorkModes] = React.useState<string[]>(initial.workModes);
  const submitRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (state?.ok === false) {
      announce(state.fieldErrors ? "Check the highlighted fields." : state.message);
      submitRef.current?.focus();
    }
  }, [state, announce]);

  const fieldErrors = state?.ok === false ? state.fieldErrors : undefined;
  const generalError = state?.ok === false && !fieldErrors ? state.message || messageFor("unexpected") : undefined;
  const ids = {
    titles: `${baseId}-titles`,
    seniority: `${baseId}-seniority`,
    locations: `${baseId}-locations`,
    workModes: `${baseId}-workmodes`,
  };
  const errorId = (key: keyof typeof ids) => (fieldErrors?.[key] ? `${ids[key]}-error` : undefined);

  return (
    <form onSubmit={(event) => submitViaTransition(event, formAction)} noValidate className="flex max-w-2xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="text-xs font-medium text-muted-foreground">Step 2 of 2</p>
        <h1 className="text-xl leading-7 font-semibold">What jobs are you after?</h1>
        <p className="text-sm text-muted-foreground">
          New postings are checked against these, and the fit score reads them too. You can change them any time on the Preferences page.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.titles} className="text-sm font-medium">
          Job titles
        </label>
        <ChipField
          id={ids.titles}
          name="titles"
          defaultValues={initial.titles}
          placeholder="Add a title"
          aria-describedby={errorId("titles") ?? `${ids.titles}-hint`}
          invalid={Boolean(fieldErrors?.titles)}
        />
        <FieldNote id={ids.titles} error={fieldErrors?.titles} hint="A posting title has to contain one of these. Press Enter or a comma after each." />
      </div>

      <div className="flex flex-col gap-1.5">
        <span id={`${ids.seniority}-label`} className="text-sm font-medium">
          Seniority
        </span>
        <ToggleGroup
          multiple
          spacing={0.5}
          value={seniority}
          onValueChange={setSeniority}
          aria-labelledby={`${ids.seniority}-label`}
          aria-describedby={errorId("seniority")}
          className={SEGMENTED_GROUP_CLASS}
        >
          {levels.map((level) => (
            <ToggleGroupItem key={level.value} value={level.value} className={SEGMENTED_ITEM_CLASS}>
              {level.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {seniority.map((level) => (
          <input key={level} type="hidden" name="seniority" value={level} />
        ))}
        <FieldNote id={ids.seniority} error={fieldErrors?.seniority} />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={ids.locations} className="text-sm font-medium">
          Locations
        </label>
        <ChipField
          id={ids.locations}
          name="locations"
          defaultValues={initial.locations}
          placeholder="Add a location"
          aria-describedby={errorId("locations") ?? `${ids.locations}-hint`}
          invalid={Boolean(fieldErrors?.locations)}
        />
        <FieldNote id={ids.locations} error={fieldErrors?.locations} hint="Matched against the posting location." />
      </div>

      <div className="flex flex-col gap-1.5">
        <span id={`${ids.workModes}-label`} className="text-sm font-medium">
          Work modes
        </span>
        <ToggleGroup
          multiple
          spacing={0.5}
          value={workModes}
          onValueChange={setWorkModes}
          aria-labelledby={`${ids.workModes}-label`}
          aria-describedby={errorId("workModes")}
          className={SEGMENTED_GROUP_CLASS}
        >
          {WORK_MODES.map((mode) => (
            <ToggleGroupItem key={mode} value={mode} className={SEGMENTED_ITEM_CLASS}>
              {WORK_MODE_LABELS[mode]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {workModes.map((mode) => (
          <input key={mode} type="hidden" name="workModes" value={mode} />
        ))}
        <FieldNote id={ids.workModes} error={fieldErrors?.workModes} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button ref={submitRef} type="submit" disabled={pending}>
          Save and continue
        </Button>
        <Button type="button" variant="link" disabled={pending} onClick={() => void onSkip()}>
          Skip for now
        </Button>
        <Link href={WELCOME_PATH} className="text-sm text-muted-foreground underline underline-offset-4">
          Back to the resume
        </Link>
        {generalError ? (
          <p role="alert" className="text-sm text-destructive">
            {generalError}
          </p>
        ) : null}
      </div>
    </form>
  );
}

function FieldNote({ id, error, hint }: { id: string; error?: string; hint?: string }) {
  if (error) {
    return (
      <p id={`${id}-error`} className="break-words text-xs text-destructive">
        {error}
      </p>
    );
  }
  return hint ? (
    <p id={`${id}-hint`} className="text-xs text-muted-foreground">
      {hint}
    </p>
  ) : null;
}
