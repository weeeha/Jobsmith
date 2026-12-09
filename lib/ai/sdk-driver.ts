import { generateText, Output, NoObjectGeneratedError, type LanguageModel, type JSONValue } from "ai";
import type { AiDriver, AiErrorCode, AiRequest, WriteRequest } from "./driver";

export type SdkProviderOptions = Record<string, Record<string, JSONValue>>;

export function createSdkDriver(options: {
  name: "gateway" | "anthropic" | "openai-compatible";
  model: LanguageModel;
  modelId: string;
  providerOptions?: SdkProviderOptions;
  // Builds a model for a per-request id. One driver serves both the small and
  // the writing model, so a request may name its own.
  modelFor?: (id: string) => LanguageModel;
  // The model writeMarkdown uses when its request names none.
  writeModelId?: string;
  // A quick check run before every call. When it says no, the call fails at
  // once with ai_error instead of waiting out its whole timeout, so a server
  // that is switched off reads as AI being off.
  isReachable?: () => Promise<boolean>;
}): AiDriver {
  async function unreachable() {
    return options.isReachable !== undefined && !(await options.isReachable());
  }
  function pick(requested: string | undefined, fallbackId: string | undefined) {
    const id = requested ?? fallbackId;
    if (id !== undefined && options.modelFor && id !== options.modelId) {
      return { model: options.modelFor(id), modelId: id };
    }
    return { model: options.model, modelId: options.modelId };
  }
  function codeFor(error: unknown): AiErrorCode {
    return NoObjectGeneratedError.isInstance(error)
      ? "ai_bad_output"
      : error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")
        ? "ai_timeout"
        : "ai_error";
  }
  return {
    name: options.name,
    modelId: options.modelId,
    async writeMarkdown(request: WriteRequest) {
      try {
        if (await unreachable()) return { ok: false as const, code: "ai_error" as const, message: "ai_error" };
        const picked = pick(request.model, options.writeModelId);
        const result = await generateText({
          model: picked.model,
          instructions: request.instructions,
          prompt: request.prompt,
          maxRetries: 1,
          maxOutputTokens: request.maxOutputTokens,
          timeout: request.timeoutMs,
          providerOptions: options.providerOptions,
        });
        // A reply that stopped because the token limit ran out is cut off
        // mid-document, which is worse than an error: it would read as finished.
        if (result.finishReason === "length") {
          return { ok: false as const, code: "ai_truncated" as const, message: "ai_truncated" };
        }
        if (result.text.trim() === "") {
          return { ok: false as const, code: "ai_bad_output" as const, message: "ai_bad_output" };
        }
        return {
          ok: true as const,
          data: {
            text: result.text,
            modelId: picked.modelId,
            usage: { inputTokens: result.usage.inputTokens ?? null, outputTokens: result.usage.outputTokens ?? null },
          },
        };
      } catch (error) {
        const code = codeFor(error);
        return { ok: false as const, code, message: code };
      }
    },
    async generate<T>(request: AiRequest<T>) {
      try {
        if (await unreachable()) return { ok: false as const, code: "ai_error" as const, message: "ai_error" };
        const picked = pick(request.model, undefined);
        const result = await generateText({
          model: picked.model,
          instructions: request.instructions,
          prompt: request.prompt,
          output: Output.object({ schema: request.schema }),
          maxRetries: 1,
          maxOutputTokens: request.maxOutputTokens,
          timeout: request.timeoutMs,
          providerOptions: options.providerOptions,
        });
        return {
          ok: true as const,
          data: {
            object: result.output as T,
            modelId: picked.modelId,
            usage: { inputTokens: result.usage.inputTokens ?? null, outputTokens: result.usage.outputTokens ?? null },
          },
        };
      } catch (error) {
        // NoObjectGeneratedError covers every shape of "the model's reply
        // did not match the schema": missing keys, non-JSON text and an
        // out-of-enum value all throw this one class in ai
        // 7.0.114. A TimeoutError or AbortError is the `timeout` option
        // firing; anything else is an unclassified provider error.
        const code = codeFor(error);
        return { ok: false as const, code, message: code };
      }
    },
  };
}
