import { type Result, ok, fail } from "@/lib/result";
import type { MergeChunk } from "./merge";
import type { TwoWayChunk } from "./two-way";
import { bodyFromUnits } from "./units";

export type Resolution = "mine" | "theirs" | { write: string };
export type Choices = Record<number, Resolution>;
export type CarryChunk = MergeChunk | TwoWayChunk;

// A three-way conflict needs a choice. A two-way choice defaults to the new
// text, which is what the version would hold if nothing were carried.
function isOpen(chunk: CarryChunk, choices: Choices): boolean {
  return chunk.type === "conflict" && choices[chunk.id] === undefined;
}

export function firstUnresolved(chunks: CarryChunk[], choices: Choices): number | null {
  let lowest: number | null = null;
  for (const chunk of chunks) {
    if (chunk.type === "conflict" && isOpen(chunk, choices) && (lowest === null || chunk.id < lowest)) {
      lowest = chunk.id;
    }
  }
  return lowest;
}

function written(text: string): string[] {
  if (text.length === 0) return [];
  return [text.endsWith("\n") ? text : `${text}\n`];
}

export function applyChoices(chunks: CarryChunk[], choices: Choices): Result<{ body: string }, "unresolved"> {
  if (firstUnresolved(chunks, choices) !== null) {
    return fail("unresolved", "Pick a side for every change first.");
  }

  const units: string[] = [];
  for (const chunk of chunks) {
    if (chunk.type === "ok" || chunk.type === "same") {
      units.push(...chunk.units);
      continue;
    }
    const resolution = choices[chunk.id] ?? "theirs";
    if (resolution === "mine") units.push(...chunk.mine);
    else if (resolution === "theirs") units.push(...chunk.theirs);
    else units.push(...written(resolution.write));
  }
  return ok({ body: bodyFromUnits(units) });
}
