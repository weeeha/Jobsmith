import { DrizzleQueryError } from "drizzle-orm";
import type { AiErrorCode } from "@/lib/ai/driver";
import type { ImageErrorCode } from "./driver";
import type { IllustrationStyle } from "./values";

// One line per run. Ids, the style, codes, the model id and the duration
// only: never scene text, posting text or image bytes.
export type IllustrationLogLine = {
  opportunityId: string | null;
  style: IllustrationStyle;
  outcome: "done" | "failed" | "late";
  reason: ImageErrorCode | AiErrorCode | "ai_off" | "image_off" | "run_error" | "job_closed" | null;
  modelId: string | null;
  ms: number;
};

export function logIllustration(line: IllustrationLogLine): void {
  const text = JSON.stringify(line);
  if (line.outcome === "failed") console.warn("[illustrate]", text);
  else console.info("[illustrate]", text);
}

// The error's constructor name, plus the Postgres code and constraint for a
// database error, never a message.
export function logIllustrationError(opportunityId: string | null, style: IllustrationStyle, error: unknown): void {
  const name = error instanceof Error ? error.constructor.name : "UnknownError";
  const line: Record<string, string | null | undefined> = { opportunityId, style, error: name };
  if (error instanceof DrizzleQueryError) {
    const cause = error.cause as { code?: string; constraint?: string } | undefined;
    line.code = cause?.code;
    line.constraint = cause?.constraint;
  }
  console.error("[illustrate]", JSON.stringify(line));
}
