"use client";

import * as React from "react";
import { Textarea } from "@/components/ui/textarea";
import { DEBRIEF_COPY } from "@/lib/debrief/copy";
import { MAX_DEBRIEF_TEXT_BYTES } from "@/lib/debrief/values";

const ACCEPT = ".txt,.md,.vtt,.srt,text/plain,text/markdown,text/vtt";

// The transcript box. A chosen file is read in the browser into the box, so
// what is saved is always what the user can see and edit first.
export function NotesField(props: { value: string; onChange(value: string): void }): React.ReactElement {
  const id = React.useId();
  const [error, setError] = React.useState<string | null>(null);

  async function readFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_DEBRIEF_TEXT_BYTES) {
      setError(DEBRIEF_COPY.entry.fileTooLarge);
      return;
    }
    setError(null);
    props.onChange(await file.text());
  }

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={`${id}-text`} className="text-sm font-medium text-foreground">
        {DEBRIEF_COPY.entry.transcript}
      </label>
      <p id={`${id}-help`} className="text-sm text-muted-foreground">
        {DEBRIEF_COPY.entry.transcriptHelp}
      </p>
      <Textarea
        id={`${id}-text`}
        name="text"
        rows={6}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        aria-describedby={error ? `${id}-help ${id}-error` : `${id}-help`}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-file`} className="text-sm text-foreground">
          {DEBRIEF_COPY.entry.chooseFile}
        </label>
        <input
          id={`${id}-file`}
          type="file"
          accept={ACCEPT}
          onChange={readFile}
          className="text-sm text-muted-foreground file:mr-3 file:rounded-lg file:border file:border-border-control file:bg-surface-input file:px-3 file:py-1.5 file:text-sm file:text-foreground"
        />
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
