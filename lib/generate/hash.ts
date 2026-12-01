import { createHash } from "node:crypto";
import type { GenerationTask } from "./values";

// Keys sorted at every depth, so the same facts always give the same text.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, v]) => [k, canonical(v)]),
    );
  }
  return value;
}

/** What identifies "the same request": task, job, stage and the references to every input. */
export function inputHash(parts: {
  task: GenerationTask;
  opportunityId: string | null;
  stageId: string | null;
  inputs: unknown;
}): string {
  return createHash("sha256").update(JSON.stringify(canonical(parts))).digest("hex");
}
