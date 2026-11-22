"use client";

import * as React from "react";

import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import type { Resolution } from "@/lib/compare/choices";

type Side = "mine" | "theirs" | "write";

export type ConflictCardChunk = {
  id: number;
  base?: string[];
  mine: string[];
  theirs: string[];
};

function asText(units: string[]): string {
  const joined = units.join("");
  return joined.endsWith("\n") ? joined.slice(0, -1) : joined;
}

function sideOf(value: Resolution | undefined): Side | undefined {
  if (value === undefined) return undefined;
  return typeof value === "string" ? value : "write";
}

function Block({ label, text }: { label: string; text: string }): React.ReactElement {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <pre className="mt-1 whitespace-pre-wrap break-words rounded-md border border-border bg-muted p-2 font-sans text-sm">
        {text.length === 0 ? "(nothing)" : text}
      </pre>
    </div>
  );
}

// One region both sides touched. Text only: every body is rendered as a text
// node, never as HTML. A conflict with no choice yet has no radio selected;
// a two-way choice arrives with `value` already "theirs".
export function ConflictCard(props: {
  chunk: ConflictCardChunk;
  position: number;
  total: number;
  value: Resolution | undefined;
  onChange: (id: number, next: Resolution) => void;
}): React.ReactElement {
  const { chunk, value } = props;
  const side = sideOf(value);
  const mineText = asText(chunk.mine);
  const name = `carry-choice-${chunk.id}`;
  const legendId = `${name}-legend`;

  return (
    <fieldset
      data-conflict-id={chunk.id}
      aria-labelledby={legendId}
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-border p-3"
    >
      <legend id={legendId} className="px-1 text-sm font-medium text-foreground">
        {`Change ${props.position} of ${props.total}`}
      </legend>
      <div className="grid gap-3 md:grid-cols-3">
        {chunk.base ? <Block label="The original" text={asText(chunk.base)} /> : null}
        <Block label="Your edit" text={mineText} />
        <Block label="The new text" text={asText(chunk.theirs)} />
      </div>
      <RadioGroup
        aria-labelledby={legendId}
        name={name}
        value={side ?? ""}
        onValueChange={(next) => {
          if (next === "mine" || next === "theirs") props.onChange(chunk.id, next);
          else props.onChange(chunk.id, { write: mineText });
        }}
      >
        {(
          [
            ["mine", "Keep my edit"],
            ["theirs", "Take the new text"],
            ["write", "Write it myself"],
          ] as const
        ).map(([option, label]) => (
          <label key={option} className="flex items-center gap-2 text-sm">
            <RadioGroupItem value={option} />
            {label}
          </label>
        ))}
      </RadioGroup>
      {typeof value === "object" ? (
        <Textarea
          aria-label={`Your own text for change ${props.position}`}
          rows={4}
          value={value.write}
          onChange={(event) => props.onChange(chunk.id, { write: event.target.value })}
          className="min-w-0 font-mono"
        />
      ) : null}
    </fieldset>
  );
}
