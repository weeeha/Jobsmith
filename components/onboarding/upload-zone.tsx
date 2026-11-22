"use client";

import * as React from "react";
import { UploadIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const ACCEPTED_TYPES = ".pdf,.docx,.md,.txt";

/**
 * A drop zone whose real control is a button: the keyboard path is Choose a
 * file, never drag only. The file input is hidden from assistive tech because
 * the button is its label and trigger.
 */
export function UploadZone({
  onFile,
  disabled,
  describedBy,
}: {
  onFile: (file: File) => void;
  disabled?: boolean;
  describedBy?: string;
}) {
  const input = React.useRef<HTMLInputElement>(null);
  const [over, setOver] = React.useState(false);

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        const file = event.dataTransfer.files?.[0];
        if (file && !disabled) onFile(file);
      }}
      className={cn(
        "flex flex-col items-center gap-3 rounded-lg border border-dashed border-input p-6 text-center transition-colors",
        over && "border-ring bg-muted",
      )}
    >
      <UploadIcon className="size-5 text-muted-foreground" aria-hidden="true" />
      <p className="text-sm text-muted-foreground">Drop a PDF, DOCX, markdown or text file here. Up to 5 MB.</p>
      <Button type="button" variant="outline" disabled={disabled} aria-describedby={describedBy} onClick={() => input.current?.click()}>
        Choose a file
      </Button>
      <input
        ref={input}
        type="file"
        accept={ACCEPTED_TYPES}
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        data-testid="resume-file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Cleared so choosing the same file twice still fires change.
          event.target.value = "";
          if (file) onFile(file);
        }}
      />
    </div>
  );
}
