"use client";

import * as React from "react";
import { retryGenerationAction } from "@/app/(app)/jobs/[slug]/generate-actions";
import { useAnnounce } from "@/components/live-announcer";
import { Button } from "@/components/ui/button";
import { TASK_WORDS } from "@/lib/generate/describe";
import { START_MESSAGES } from "@/lib/generate/messages";
import type { GenerationView } from "@/lib/generate/status";
import type { GenWarning, WriteTask } from "@/lib/generate/values";

/** What went wrong in the model's words-to-person form, and a way to run it again. */
export function FailedRow({
  view,
  onRetried,
  retry = retryGenerationAction,
}: {
  view: GenerationView;
  onRetried?: () => void;
  retry?: typeof retryGenerationAction;
}) {
  const announce = useAnnounce();
  const [pending, setPending] = React.useState(false);
  const [refusal, setRefusal] = React.useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <p className="text-destructive">{`Could not write your ${TASK_WORDS[view.task as WriteTask]}. ${view.message ?? ""}`}</p>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          setRefusal(null);
          const result = await retry(view.id);
          setPending(false);
          if (result.ok) {
            announce(`Writing your ${TASK_WORDS[view.task as WriteTask]}`);
            onRetried?.();
          } else {
            setRefusal(result.message || START_MESSAGES[result.code]);
          }
        }}
      >
        Try again
      </Button>
      {refusal ? (
        <p role="alert" className="text-xs text-destructive">
          {refusal}
        </p>
      ) : null}
    </div>
  );
}

export function warningText(warning: GenWarning): string {
  if (warning.code === "cv_company_not_in_resume") return `Check: ${warning.detail} is not in your resume.`;
  if (warning.code === "letter_too_long") return `Check: this letter is ${warning.detail}, over the 350 word guide.`;
  return `Check: it uses "${warning.detail}".`;
}

/** Shown above a document that was written with something worth a second look. */
export function GenerationWarnings({ warnings }: { warnings: GenWarning[] }) {
  if (warnings.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1 rounded-lg border border-border bg-muted p-3 text-sm">
      {warnings.map((warning) => (
        <li key={`${warning.code}:${warning.detail}`} className="break-words">
          {warningText(warning)}
        </li>
      ))}
    </ul>
  );
}
