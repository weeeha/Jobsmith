"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export type Choice<V extends string> = { value: V; label: React.ReactNode };

// A row of radio inputs drawn as chips. Native radios keep arrow-key moves,
// the group's name and the checked state in the accessibility tree without
// any script; the chip is only the look.
export function ChoiceChips<V extends string>(props: {
  legend: string;
  legendHidden?: boolean;
  name: string;
  choices: Choice<V>[];
  value: V | null;
  onChange(value: V): void;
  className?: string;
}): React.ReactElement {
  return (
    <fieldset className={cn("flex flex-col gap-2", props.className)}>
      <legend className={cn("mb-2 text-sm font-medium text-foreground", props.legendHidden && "sr-only")}>{props.legend}</legend>
      <div className="flex flex-wrap gap-2">
        {props.choices.map((choice) => (
          <label
            key={choice.value}
            className={cn(
              "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-control bg-surface-input px-3 text-sm text-foreground transition-colors",
              "hover:border-ring has-checked:border-foreground has-checked:ring-1 has-checked:ring-foreground",
              "has-focus-visible:ring-2 has-focus-visible:ring-ring",
            )}
          >
            <input
              type="radio"
              className="sr-only"
              name={props.name}
              value={choice.value}
              checked={props.value === choice.value}
              onChange={() => props.onChange(choice.value)}
            />
            {choice.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
