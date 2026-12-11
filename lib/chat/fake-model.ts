import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4StreamPart,
  LanguageModelV4Usage,
} from "@ai-sdk/provider";

// The chat model for AI_PROVIDER=fake: no network, a fixed reply. A message
// that mentions jobs first calls list_jobs, so the tool path runs end to end
// in development and in the e2e suite. On a job page, a message that asks to
// file a note calls add_message, so the Allow / Don't allow step runs too.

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

/** The sentence that answers the last tool result, or null when there is none. */
function replyToToolResult(options: LanguageModelV4CallOptions): string | null {
  const last = options.prompt[options.prompt.length - 1];
  if (!last || last.role !== "tool") return null;
  for (const part of last.content) {
    if (part.type !== "tool-result") continue;
    if (part.toolName === "add_message") {
      return part.output.type === "json" ? "Filed the note. This reply comes from the demo model." : "Okay, nothing was filed. This reply comes from the demo model.";
    }
    if (part.output.type !== "json") continue;
    const value = part.output.value as { jobs?: unknown[] } | null;
    if (value && Array.isArray(value.jobs)) {
      const count = value.jobs.length;
      return `You have ${count} active ${count === 1 ? "job" : "jobs"}. This reply comes from the demo model.`;
    }
  }
  return "You have 0 active jobs. This reply comes from the demo model.";
}

/** The job the panel sits beside, read from the instructions' own sentence. */
function jobSlug(options: LanguageModelV4CallOptions): string | null {
  return /job with the slug ([a-z0-9-]+)\./i.exec(JSON.stringify(options))?.[1] ?? null;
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
  const answer = replyToToolResult(options);
  if (answer !== null) return textParts(answer);
  const asked = lastUserText(options);
  const slug = jobSlug(options);
  if (slug && /\bfile a note\b/i.test(asked) && (options.tools?.some((t) => t.name === "add_message") ?? false)) {
    const input = { slug, direction: "out", channel: "phone", sent_at: "2026-01-01T12:00:00+00:00", body_md: "Call note filed from the assistant panel." };
    return [
      { type: "tool-call", toolCallId: "fake-call-2", toolName: "add_message", input: JSON.stringify(input) },
      { type: "finish", finishReason: { unified: "tool-calls", raw: "tool_use" }, usage: USAGE },
    ];
  }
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
