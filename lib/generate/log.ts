import { DrizzleQueryError } from "drizzle-orm";
import type { GenerationTask, RunErrorCode } from "./values";

// One line per run: ids, codes, the model id, tokens and milliseconds. Never a
// posting, a resume, a note or a generated document.
export type GenLogLine = {
  generationId: string;
  task: GenerationTask;
  outcome: "done" | "failed" | "unchanged";
  code: RunErrorCode | null;
  modelId: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  ms: number;
};

export function logGen(line: GenLogLine): void {
  console.info("[gen]", JSON.stringify(line));
}

// The error's constructor name, plus the Postgres code and constraint for a
// database error, never a message: Drizzle's message carries the bound values.
export function logGenError(generationId: string, error: unknown): void {
  const line: Record<string, string | null | undefined> = {
    generationId,
    error: error instanceof Error ? error.constructor.name : "UnknownError",
  };
  if (error instanceof DrizzleQueryError) {
    const cause = error.cause as { code?: string; constraint?: string } | undefined;
    line.code = cause?.code;
    line.constraint = cause?.constraint;
  }
  console.error("[gen]", JSON.stringify(line));
}
