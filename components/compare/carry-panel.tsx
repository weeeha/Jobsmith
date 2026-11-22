"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { useAnnounce } from "@/components/live-announcer";
import { Button } from "@/components/ui/button";
import { ConflictCard } from "@/components/compare/conflict-card";
import type { CarryActionResult, CarryInput } from "@/components/compare/carry-types";
import type { CarryModel } from "@/lib/compare/carry-model";
import { firstUnresolved, type Choices, type Resolution } from "@/lib/compare/choices";
import { previewParts } from "@/lib/compare/carry-preview";

function successMessage(result: Extract<CarryActionResult, { ok: true }>, ontoVersion: number): string {
  if (result.status === "versioned") {
    return `Version ${ontoVersion} was sent, so your edits were saved as version ${result.version}.`;
  }
  if (result.status === "unchanged") return `Version ${ontoVersion} already holds your edits.`;
  return `Saved your edits to version ${result.version}.`;
}

export function CarryPanel(props: {
  model: CarryModel;
  fromVersion: number;
  ontoVersion: number;
  fromHash: string;
  ontoHash: string;
  submit(input: CarryInput): Promise<CarryActionResult>;
}): React.ReactElement {
  const { model, ontoVersion } = props;
  const router = useRouter();
  const announce = useAnnounce();
  const [choices, setChoices] = React.useState<Choices>({});
  const [pending, startTransition] = React.useTransition();
  const [problem, setProblem] = React.useState<string | null>(null);
  const rootRef = React.useRef<HTMLElement>(null);

  const conflicts = model.chunks.flatMap((chunk) =>
    chunk.type === "conflict" || chunk.type === "choice" ? [chunk] : [],
  );
  const parts = previewParts(model.chunks, choices);

  function change(id: number, next: Resolution) {
    setProblem(null);
    setChoices((current) => ({ ...current, [id]: next }));
  }

  function save() {
    const open = firstUnresolved(model.chunks, choices);
    if (open !== null) {
      const message = "Pick a side for every change first.";
      setProblem(message);
      announce(message);
      rootRef.current
        ?.querySelector<HTMLElement>(`[data-conflict-id="${open}"] [role="radio"]`)
        ?.focus();
      return;
    }
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await props.submit({
          fromVersion: props.fromVersion,
          ontoVersion,
          fromHash: props.fromHash,
          ontoHash: props.ontoHash,
          choices,
        });
        if (result.ok) {
          const sentence = successMessage(result, ontoVersion);
          toast.success(sentence);
          announce(sentence);
          router.push(result.href);
          return;
        }
        if (result.code === "stale") {
          const sentence = `Version ${ontoVersion} changed since you opened this. Here is a fresh merge.`;
          setProblem(sentence);
          announce(sentence);
          router.refresh();
          return;
        }
        setProblem(result.message);
      } catch (error) {
        console.error("carry edits failed", error);
        setProblem("Something went wrong. Try again.");
      }
    });
  }

  return (
    <section
      id="carry"
      ref={rootRef}
      aria-label="Carry your edits forward"
      className="flex min-w-0 flex-col gap-4 rounded-lg border border-border p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold">Carry your edits forward</h2>
        <p className="text-sm text-muted-foreground">{model.summary}</p>
      </div>

      {conflicts.map((chunk, index) => {
        const value = choices[chunk.id] ?? (chunk.type === "choice" ? "theirs" : undefined);
        return (
          <ConflictCard
            key={chunk.id}
            chunk={chunk}
            position={index + 1}
            total={conflicts.length}
            value={value}
            onChange={change}
          />
        );
      })}

      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="text-sm font-medium">Preview of version {ontoVersion} with your edits</h3>
        <div
          data-testid="carry-preview"
          className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-muted p-3 text-sm"
        >
          {parts.map((part, index) =>
            part.open ? (
              <span key={index} data-open="" className="block rounded-sm border border-dashed border-border bg-background">
                <span className="block text-xs font-medium text-muted-foreground">Needs a choice</span>
                {part.text}
              </span>
            ) : (
              <React.Fragment key={index}>{part.text}</React.Fragment>
            ),
          )}
        </div>
      </div>

      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
      <div>
        <Button onClick={save} disabled={pending}>
          {`Save to version ${ontoVersion}`}
        </Button>
      </div>
    </section>
  );
}
