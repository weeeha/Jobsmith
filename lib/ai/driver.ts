import type { z } from "zod";
import type { Result } from "@/lib/result";
import type { AiProvider } from "./config";

export const AI_TASKS = [
  "extract_posting",
  "score_fit",
  "extract_resume",
  "extract_me",
  "fit_brief",
  "tailored_cv",
  "cover_letter",
  "question_bank",
  "describe_scene",
] as const;
export type AiTask = (typeof AI_TASKS)[number];

export type AiErrorCode = "ai_timeout" | "ai_bad_output" | "ai_error" | "ai_truncated";
export type AiUsage = { inputTokens: number | null; outputTokens: number | null };

export type AiRequest<T> = {
  task: AiTask;
  schema: z.ZodType<T>;
  instructions: string;
  prompt: string;
  maxOutputTokens: number;
  timeoutMs: number;
  userId: string;
  // A model id for this request alone; the driver's own model is used when absent.
  model?: string;
};

// Free-form markdown, not a schema: the four generated documents.
export type WriteRequest = {
  task: AiTask;
  instructions: string;
  prompt: string;
  maxOutputTokens: number;
  timeoutMs: number;
  userId: string;
  model?: string;
};

export type AiResponse<T> = { object: T; modelId: string; usage: AiUsage };

export interface AiDriver {
  readonly name: AiProvider;
  readonly modelId: string;
  generate<T>(request: AiRequest<T>): Promise<Result<AiResponse<T>, AiErrorCode>>;
  writeMarkdown(request: WriteRequest): Promise<Result<{ text: string; modelId: string; usage: AiUsage }, AiErrorCode>>;
}
