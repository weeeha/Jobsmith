import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  isToolUIPart,
  safeValidateUIMessages,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import type { BridgeDeps } from "@/lib/bridge/auth";
import type { Scoped } from "@/lib/db/scoped";
import type { Meter } from "@/lib/credits/meter";
import { refundFor, reserveFor } from "@/lib/credits/metered";
import { refusalMessage } from "@/lib/credits/refusal";
import type { ChatModel } from "./model";
import { chatToolApproval, chatTools } from "./tools";
import { chatInstructions, pageFromPath } from "./instructions";

export type ChatDeps = {
  model: ChatModel | null;
  bridge: BridgeDeps;
  meter?: Meter;
  now(): Date;
};

// A body past this is not a conversation anyone typed; the panel keeps the
// thread in memory, so a long one is trimmed to its last messages instead.
export const MAX_BODY_CHARS = 400_000;
export const MAX_MESSAGES = 40;
export const MAX_STEPS = 6;
export const MAX_OUTPUT_TOKENS = 2_000;

const NO_STORE = { "cache-control": "private, no-store" };

// A request ends with the user's words, or with their answer to a write the
// assistant asked to make (Allow or Don't allow in the panel).
function endsWithTheUser(messages: UIMessage[]): boolean {
  const last = messages[messages.length - 1]!;
  if (last.role === "user") return true;
  return last.role === "assistant" && last.parts.some((part) => isToolUIPart(part) && part.state === "approval-responded");
}

function fail(status: number, error: string, message: string): Response {
  return Response.json({ error, message }, { status, headers: NO_STORE });
}

export async function handleChat(deps: ChatDeps, user: { id: string; s: Scoped }, request: Request): Promise<Response> {
  if (!deps.model) return fail(503, "ai_off", "AI is switched off on this copy of Jobsmith.");

  const raw = await request.text();
  if (raw.length > MAX_BODY_CHARS) return fail(413, "too_large", "This conversation is too long. Start a new one.");
  let body: { messages?: unknown; page?: unknown };
  try {
    body = JSON.parse(raw) as typeof body;
  } catch {
    return fail(400, "invalid", "The request was not valid JSON.");
  }
  if (!Array.isArray(body.messages) || body.messages.length === 0) return fail(400, "invalid", "No messages were sent.");
  const validated = await safeValidateUIMessages<UIMessage>({ messages: body.messages.slice(-MAX_MESSAGES) });
  if (!validated.success) return fail(400, "invalid", "The messages were not in the expected shape.");
  const messages = validated.data;
  if (!endsWithTheUser(messages)) return fail(400, "invalid", "The last message must be the user's.");

  const now = deps.now();
  const metering = { meter: deps.meter, db: deps.bridge.db };
  const reserved = await reserveFor(metering, { userId: user.id, task: "chat", now });
  if (reserved.kind === "refused") return fail(402, reserved.code, refusalMessage(reserved.code));

  const requestId = deps.bridge.requestId();
  const tools = chatTools({ s: user.s, deps: deps.bridge, requestId, now });
  const page = pageFromPath(typeof body.page === "string" ? body.page : undefined);

  let refunded = false;
  const refund = async () => {
    if (refunded) return;
    refunded = true;
    await refundFor(metering, reserved.reservation, { userId: user.id, now: deps.now() });
  };

  let modelMessages;
  try {
    modelMessages = await convertToModelMessages(messages, { tools, ignoreIncompleteToolCalls: true });
  } catch {
    await refund();
    return fail(400, "invalid", "The messages could not be read.");
  }

  const result = streamText({
    model: deps.model.model,
    instructions: chatInstructions(page, now),
    messages: modelMessages,
    tools,
    toolApproval: chatToolApproval(),
    stopWhen: isStepCount(MAX_STEPS),
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    maxRetries: 1,
    providerOptions: deps.model.providerOptions,
    abortSignal: request.signal,
    onError: async ({ error }) => {
      console.error("[chat]", requestId, error instanceof Error ? error.constructor.name : "UnknownError");
      await refund();
    },
  });

  return createUIMessageStreamResponse({
    headers: NO_STORE,
    stream: toUIMessageStream({
      stream: result.stream,
      originalMessages: messages,
      // Never the provider's own text: it can carry request details.
      onError: () => "The assistant could not answer. Try again in a moment.",
    }),
  });
}
