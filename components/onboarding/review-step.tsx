"use client";

import * as React from "react";

import { ChipField } from "@/components/chip-field";
import { useAnnounce } from "@/components/live-announcer";
import { Markdown } from "@/components/markdown";
import { ModeTabs } from "@/components/super-ai/mode-tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { submitFormData } from "@/lib/forms/submit";
import type { FormState } from "@/lib/forms/state";
import type { ResumeDraft } from "@/lib/onboarding/draft-types";
import { HEADLINE_MAX } from "@/lib/profile";
import { messageFor } from "@/lib/pipeline/messages";

const AI_OFF_LINE =
  "The text was read from your file. The headline and the preferences below are yours to type; nothing was suggested.";
const NO_CREDITS_LINE =
  "Out of credits, so the text was not cleaned up. This is what was read from your file. Check it, then add a headline and your preferences.";
const AI_FAILED_LINE =
  "We could not clean the text up, so this is what was read from your file. Check it, then add a headline and your preferences.";

/** Step 3 (after reading): check everything, then save. */
export function ReviewStep({
  draft,
  generationId,
  timezone,
  action,
  onDiscard,
}: {
  draft: ResumeDraft;
  generationId: string;
  timezone: string;
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  onDiscard: () => Promise<void>;
}) {
  const announce = useAnnounce();
  const baseId = React.useId();
  const [shown, setShown] = React.useState<"cleaned" | "extracted">(draft.shown);
  const [text, setText] = React.useState(draft.shown === "cleaned" && draft.cleanedMd ? draft.cleanedMd : draft.extractedText);
  const [headline, setHeadline] = React.useState(draft.headline ?? "");
  const [mode, setMode] = React.useState<"write" | "preview">("write");
  const [state, formAction, pending] = React.useActionState<FormState, FormData>(action, undefined);
  const submitRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    announce("Your resume is ready to review");
  }, [announce]);
  React.useEffect(() => {
    if (state?.ok === false) {
      announce(state.fieldErrors ? "Check the highlighted fields." : state.message);
      submitRef.current?.focus();
    }
  }, [state, announce]);

  const fieldErrors = state?.ok === false ? state.fieldErrors : undefined;
  const generalError = state?.ok === false && !fieldErrors ? state.message || messageFor("unexpected") : undefined;
  const canUseCleaned = shown === "extracted" && draft.cleanedMd !== null;
  const ids = { headline: `${baseId}-headline`, resume: `${baseId}-resume` };
  const s = draft.suggestions;

  return (
    <form onSubmit={(event) => {
        // The browser's own zone, read at submit; the server uses it only while
        // the account still has the default zone.
        event.preventDefault();
        submitFormData(event.currentTarget, formAction, {
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || timezone,
        });
      }} noValidate className="flex max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="text-xs font-medium text-muted-foreground">Step 2 of 2</p>
        <h1 className="text-xl leading-7 font-semibold">Check your profile</h1>
        <p className="text-sm text-muted-foreground">
          {draft.reason === "ai_off"
            ? AI_OFF_LINE
            : draft.reason === "no_credits"
              ? NO_CREDITS_LINE
              : draft.reason === "ai_failed"
                ? AI_FAILED_LINE
                : "Nothing is saved until you press Save profile."}
        </p>
      </div>

      <input type="hidden" name="generationId" value={generationId} />

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={ids.headline}>Headline</Label>
        <Input
          id={ids.headline}
          name="headline"
          value={headline}
          onChange={(event) => setHeadline(event.target.value)}
          aria-invalid={Boolean(fieldErrors?.headline)}
          aria-describedby={`${ids.headline}-count`}
        />
        <p id={`${ids.headline}-count`} className={headline.length > HEADLINE_MAX ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
          {headline.length} of {HEADLINE_MAX} characters
        </p>
        {fieldErrors?.headline ? <p className="break-words text-xs text-destructive">{fieldErrors.headline}</p> : null}
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-medium">What you are looking for</legend>
        <ChipRow id={`${baseId}-titles`} label="Job titles" name="titles" values={s.titles} />
        <ChipRow id={`${baseId}-seniority`} label="Seniority" name="seniority" values={s.seniority} />
        <ChipRow id={`${baseId}-locations`} label="Locations" name="locations" values={s.locations} />
        <ChipRow id={`${baseId}-workmodes`} label="Work modes" name="workModes" values={s.workModes} />
        <p className="text-xs text-muted-foreground">These fill only the lists you have not already filled on the Preferences page.</p>
      </fieldset>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label htmlFor={ids.resume}>Resume</Label>
          <ModeTabs
            modes={[
              { value: "write", label: "Write" },
              { value: "preview", label: "Preview" },
            ]}
            value={mode}
            onValueChange={(value) => setMode(value as "write" | "preview")}
            label="Editor view"
          />
        </div>
        {mode === "write" ? (
          <Textarea
            id={ids.resume}
            name="resumeMd"
            rows={18}
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-invalid={Boolean(fieldErrors?.resumeMd)}
            className="min-w-0 font-mono"
          />
        ) : (
          <>
            <input type="hidden" name="resumeMd" value={text} />
            <Markdown source={text} headingBase={3} />
          </>
        )}
        {fieldErrors?.resumeMd ? <p className="break-words text-xs text-destructive">{fieldErrors.resumeMd}</p> : null}
        {canUseCleaned ? (
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setShown("cleaned");
                setText(draft.cleanedMd ?? "");
                announce("Showing the cleaned-up version");
              }}
            >
              Use the cleaned-up version
            </Button>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button ref={submitRef} type="submit" disabled={pending}>
          Save profile
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => void onDiscard()}>
          Start over
        </Button>
        {generalError ? (
          <p role="alert" className="text-sm text-destructive">
            {generalError}
          </p>
        ) : null}
      </div>
    </form>
  );
}

function ChipRow({ id, label, name, values }: { id: string; label: string; name: string; values: readonly string[] }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <ChipField id={id} name={name} defaultValues={values} />
    </div>
  );
}
