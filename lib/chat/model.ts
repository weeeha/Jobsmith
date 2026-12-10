import { createGateway } from "@ai-sdk/gateway";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import type { AiConfig } from "@/lib/ai/config";
import { GATEWAY_PROVIDER_OPTIONS, OPENAI_COMPATIBLE_PROVIDER_OPTIONS } from "@/lib/ai";
import type { SdkProviderOptions } from "@/lib/ai/sdk-driver";
import { fakeChatModel } from "./fake-model";

export type ChatModel = { model: LanguageModel; modelId: string; providerOptions?: SdkProviderOptions };

// The chat panel talks with the writing model (AI_MODEL_WRITE): it calls tools
// and answers in prose, which the small reading model does less well. Null
// when AI is off, so the panel can say so instead of failing per message.
export function chatModelFromConfig(config: AiConfig | null): ChatModel | null {
  if (!config) return null;
  const id = config.modelWrite;
  if (config.provider === "gateway") {
    const gateway = createGateway(config.apiKey ? { apiKey: config.apiKey } : {});
    return { model: gateway(id), modelId: id, providerOptions: GATEWAY_PROVIDER_OPTIONS };
  }
  if (config.provider === "anthropic") {
    return { model: createAnthropic({ apiKey: config.apiKey })(id), modelId: id };
  }
  if (config.provider === "openai-compatible") {
    const provider = createOpenAICompatible({
      name: "openaiCompatible",
      baseURL: config.baseUrl,
      apiKey: config.apiKey,
      includeUsage: true,
    });
    return { model: provider(id), modelId: id, providerOptions: OPENAI_COMPATIBLE_PROVIDER_OPTIONS };
  }
  return { model: fakeChatModel(), modelId: "fake-chat" };
}
