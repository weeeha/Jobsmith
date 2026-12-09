"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { useAnnounce } from "@/components/live-announcer";
import { UploadZone } from "@/components/onboarding/upload-zone";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { uploadResume, type UploadResponse } from "@/lib/onboarding/client";

/** Step 1: a file, or pasted text, or neither (then step 2 asks for the jobs directly). */
export function ResumeStep({
  skipHref,
  upload = uploadResume,
}: {
  skipHref: string;
  upload?: (input: File | string) => Promise<UploadResponse>;
}) {
  const router = useRouter();
  const announce = useAnnounce();
  const baseId = React.useId();
  const pasteRef = React.useRef<HTMLTextAreaElement>(null);
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // Counts failures, so the same message twice in a row still moves focus.
  const [failures, setFailures] = React.useState(0);
  const errorId = `${baseId}-error`;

  async function send(input: File | string) {
    setBusy(true);
    setError(null);
    announce("Reading your resume");
    const result = await upload(input);
    if (result.ok) {
      announce("Your resume is ready to review");
      router.push(`/welcome?draft=${result.generationId}`);
      return;
    }
    setBusy(false);
    setError(result.message);
    setFailures((n) => n + 1);
    announce(result.message);
  }

  // Whatever went wrong, the way forward is the paste box. It is disabled while
  // busy, so focus moves only after that render has been committed.
  React.useEffect(() => {
    if (failures > 0) pasteRef.current?.focus();
  }, [failures]);

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="text-xs font-medium text-muted-foreground">Step 1 of 2</p>
        <h1 className="text-xl leading-7 font-semibold">Start with your resume</h1>
        <p className="text-sm text-muted-foreground">
          We read the text, suggest a headline and the roles you are after, and you check it all before anything is saved. The original file is never kept.
        </p>
      </div>

      <UploadZone disabled={busy} describedBy={error ? errorId : undefined} onFile={(file) => void send(file)} />

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${baseId}-paste`}>Paste your resume</Label>
        <Textarea
          id={`${baseId}-paste`}
          ref={pasteRef}
          rows={10}
          value={text}
          disabled={busy}
          onChange={(event) => setText(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="min-w-0 font-mono"
        />
        {error ? (
          <p id={errorId} role="alert" className="break-words text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={busy || text.trim() === ""} onClick={() => void send(text)}>
          Continue
        </Button>
        {busy ? null : (
          <Link href={skipHref} className={buttonVariants({ variant: "link" })}>
            Skip for now
          </Link>
        )}
        {busy ? <p className="text-sm text-muted-foreground">Reading your resume</p> : null}
      </div>
    </div>
  );
}
