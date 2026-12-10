import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4StreamPart,
  LanguageModelV4Usage,
} from "@ai-sdk/provider";

// The chat model for AI_PROVIDER=fake: no network, a fixed reply. A message
// that mentions jobs first calls list_jobs, so the tool path runs end to end
// in development and in the e2e suite.

const USAGE: LanguageModelV4Usage = {
  inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 0, text: 0, reasoning: 0 },
};

function lastUserText(options: LanguageModelV4CallOptions): string {
  for (let i = options.prompt.length - 1; i >= 0; i--) {
    const message = options.prompt[i]!;
    if (message.role !== "user") continue;
    return message.content.map((part) => (part.type === "text" ? part.text : "")).join(" ");
  }
  return "";
}

function jobCountFromToolResult(options: LanguageModelV4CallOptions): number | null {
  const last = options.prompt[options.prompt.length - 1];
  if (!last || last.role !== "tool") return null;
  for (const part of last.content) {
    if (part.type !== "tool-result" || part.output.type !== "json") continue;
    const value = part.output.value as { jobs?: unknown[] } | null;
    if (value && Array.isArray(value.jobs)) return value.jobs.length;
  }
  return 0;
}

function textParts(text: string): LanguageModelV4StreamPart[] {
  return [
    { type: "text-start", id: "t" },
    ...text.split(/(?<= )/).map((delta): LanguageModelV4StreamPart => ({ type: "text-delta", id: "t", delta })),
    { type: "text-end", id: "t" },
    { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage: USAGE },
  ];
}

export function fakeReply(options: LanguageModelV4CallOptions): LanguageModelV4StreamPart[] {
  const count = jobCountFromToolResult(options);
  if (count !== null) {
    return textParts(`You have ${count} active ${count === 1 ? "job" : "jobs"}. This reply comes from the demo model.`);
  }
  const asked = lastUserText(options);
  const canList = options.tools?.some((t) => t.name === "list_jobs") ?? false;
  if (canList && /\bjobs?\b/i.test(asked)) {
    return [
      { type: "tool-call", toolCallId: "fake-call-1", toolName: "list_jobs", input: JSON.stringify({ status: "active" }) },
      { type: "finish", finishReason: { unified: "tool-calls", raw: "tool_use" }, usage: USAGE },
    ];
  }
  return textParts(`You asked: "${asked.trim()}". This reply comes from the demo model, so it knows nothing yet.`);
}

export function fakeChatModel(): LanguageModelV4 {
  return {
    specificationVersion: "v4",
    provider: "fake",
    modelId: "fake-chat",
    supportedUrls: {},
    async doGenerate() {
      throw new Error("The fake chat model only streams.");
    },
    async doStream(options) {
      const parts = fakeReply(options);
      const stream = new ReadableStream<LanguageModelV4StreamPart>({
        start(controller) {
          controller.enqueue({ type: "stream-start", warnings: [] });
          for (const part of parts) controller.enqueue(part);
          controller.close();
        },
      });
      return { stream };
    },
  };
}
