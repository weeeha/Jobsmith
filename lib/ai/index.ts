import { createGateway } from "@ai-sdk/gateway";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { env } from "@/lib/env";
import type { AiConfig } from "./config";
import type { AiDriver } from "./driver";
import { createSdkDriver, type SdkProviderOptions } from "./sdk-driver";
import { createFakeDriver } from "./fake";

export const GATEWAY_PROVIDER_OPTIONS = { gateway: { zeroDataRetention: true } } as const satisfies SdkProviderOptions;

// Qwen's chat template reads this to skip its thinking block. With thinking on,
// some structured replies came back empty; the extra key is harmless to a
// model whose template does not read it.
export const OPENAI_COMPATIBLE_PROVIDER_OPTIONS = {
  openaiCompatible: { chat_template_kwargs: { enable_thinking: false } },
} as const satisfies SdkProviderOptions;

// How long the reachability check before each call may take. A local server
// answers its model list in milliseconds; a machine that is off or asleep
// would otherwise hold intake for the request's whole timeout.
export const OPENAI_COMPATIBLE_PROBE_TIMEOUT_MS = 2_000;

export function openAiCompatibleProbe(
  baseUrl: string,
  apiKey: string | undefined,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = OPENAI_COMPATIBLE_PROBE_TIMEOUT_MS,
): () => Promise<boolean> {
  const headers: Record<string, string> = apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
  return async () => {
    try {
      const response = await fetchImpl(`${baseUrl}/models`, { headers, signal: AbortSignal.timeout(timeoutMs) });
      await response.body?.cancel();
      return response.ok;
    } catch {
      return false;
    }
  };
}

export function driverFromConfig(config: AiConfig, fetchImpl?: typeof fetch): AiDriver {
  if (config.provider === "gateway") {
    const gateway = createGateway(config.apiKey ? { apiKey: config.apiKey } : {});
    return createSdkDriver({
      name: "gateway",
      model: gateway(config.model),
      modelId: config.model,
      providerOptions: GATEWAY_PROVIDER_OPTIONS,
      modelFor: (id) => gateway(id),
      writeModelId: config.modelWrite,
    });
  }
  if (config.provider === "anthropic") {
    const anthropic = createAnthropic({ apiKey: config.apiKey });
    return createSdkDriver({
      name: "anthropic",
      model: anthropic(config.model),
      modelId: config.model,
      modelFor: (id) => anthropic(id),
      writeModelId: config.modelWrite,
    });
  }
  if (config.provider === "openai-compatible") {
    const provider = createOpenAICompatible({
      name: "openaiCompatible",
      baseURL: config.baseUrl,
      apiKey: config.apiKey,
      // Sends the schema as response_format json_schema, which llama-server
      // turns into a grammar, so the reply is valid JSON by construction.
      supportsStructuredOutputs: true,
      includeUsage: true,
      fetch: fetchImpl,
    });
    return createSdkDriver({
      name: "openai-compatible",
      model: provider(config.model),
      modelId: config.model,
      providerOptions: OPENAI_COMPATIBLE_PROVIDER_OPTIONS,
      modelFor: (id) => provider(id),
      writeModelId: config.modelWrite,
      isReachable: openAiCompatibleProbe(config.baseUrl, config.apiKey, fetchImpl),
    });
  }
  return createFakeDriver();
}

let cachedDriver: AiDriver | null | undefined;

export function getAiDriver(): AiDriver | null {
  if (cachedDriver === undefined) {
    const config = env().AI;
    cachedDriver = config ? driverFromConfig(config) : null;
  }
  return cachedDriver;
}
