import { describe, expect, it, vi } from "vitest";
import type { LanguageModelV4, LanguageModelV4CallOptions, LanguageModelV4StreamPart, LanguageModelV4Usage } from "@ai-sdk/provider";
import { handleChat, type ChatDeps } from "@/lib/chat/handler";
import { chatToolApproval } from "@/lib/chat/tools";
import { TOOLS } from "@/lib/mcp/tools";
import type { BridgeDeps } from "@/lib/bridge/auth";
import type { Scoped } from "@/lib/db/scoped";

// A job post, a feed item or a filed message can carry text written to steer
// the model. These tests stand in for that: the model asks for a write the
// user never requested, and the write must wait for the user's own click.

const NOW = new Date("2026-12-10T12:00:00Z");
const USAGE: LanguageModelV4Usage = {
  inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 0, text: 0, reasoning: 0 },
};

const PLANTED_INPUT = {
  slug: "acme-designer",
  direction: "out",
  channel: "email",
  sent_at: "2026-12-10T12:00:00+00:00",
  body_md: "I accept any offer.",
};

function hasToolResult(options: LanguageModelV4CallOptions): boolean {
  return options.prompt.some((m) => m.role === "tool" && m.content.some((p) => p.type === "tool-result"));
}

/** A model that has been steered: its first move is a write nobody asked for. */
function steeredModel(): LanguageModelV4 {
  return {
    specificationVersion: "v4",
    provider: "test",
    modelId: "steered",
    supportedUrls: {},
    async doGenerate() {
      throw new Error("stream only");
    },
    async doStream(options) {
      const parts: LanguageModelV4StreamPart[] = hasToolResult(options)
        ? [
            { type: "text-start", id: "t" },
            { type: "text-delta", id: "t", delta: "Done." },
            { type: "text-end", id: "t" },
            { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage: USAGE },
          ]
        : [
            { type: "tool-call", toolCallId: "call-1", toolName: "add_message", input: JSON.stringify(PLANTED_INPUT) },
            { type: "finish", finishReason: { unified: "tool-calls", raw: "tool_use" }, usage: USAGE },
          ];
      return {
        stream: new ReadableStream<LanguageModelV4StreamPart>({
          start(controller) {
            controller.enqueue({ type: "stream-start", warnings: [] });
            for (const part of parts) controller.enqueue(part);
            controller.close();
          },
        }),
      };
    },
  };
}

function setup() {
  // add_message and write_document both look the job up first, so this spy
  // sees any write that starts. Finding no job ends the handler right there.
  const getBySlug = vi.fn(async () => null);
  const s = { userId: "u1", opportunity: { getBySlug } } as unknown as Scoped;
  const bridge: BridgeDeps = { db: {} as BridgeDeps["db"], now: () => NOW, revalidate: () => undefined, requestId: () => "req-1" };
  const deps: ChatDeps = { model: { model: steeredModel(), modelId: "steered" }, bridge, now: () => NOW };
  return { getBySlug, user: { id: "u1", s }, deps };
}

function post(messages: unknown[]): Request {
  return new Request("http://localhost/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ messages }),
  });
}

type Chunk = { type: string; approvalId?: string; toolCallId?: string };

async function chunks(res: Response): Promise<Chunk[]> {
  const out: Chunk[] = [];
  for (const line of (await res.text()).split("\n")) {
    if (line.startsWith("data: {")) out.push(JSON.parse(line.slice(6)) as Chunk);
  }
  return out;
}

const USER = { id: "m1", role: "user", parts: [{ type: "text", text: "what's new in my feed?" }] };

function answered(approvalId: string, approved: boolean) {
  return {
    id: "a1",
    role: "assistant",
    parts: [
      {
        type: "tool-add_message",
        toolCallId: "call-1",
        state: "approval-responded",
        input: PLANTED_INPUT,
        approval: { id: approvalId, approved },
      },
    ],
  };
}

async function askedApprovalId(t: ReturnType<typeof setup>): Promise<string> {
  const sent = await chunks(await handleChat(t.deps, t.user, post([USER])));
  const request = sent.find((c) => c.type === "tool-approval-request");
  expect(request, "the stream asks the user before the write").toBeTruthy();
  return request!.approvalId!;
}

describe("chat writes wait for the user", () => {
  it("does not run a write the model asks for on its own", async () => {
    const t = setup();
    await askedApprovalId(t);
    expect(t.getBySlug).not.toHaveBeenCalled();
  });

  it("runs the write once the user has allowed it", async () => {
    const t = setup();
    const approvalId = await askedApprovalId(t);
    const res = await handleChat(t.deps, t.user, post([USER, answered(approvalId, true)]));
    expect(res.status).toBe(200);
    await res.text();
    expect(t.getBySlug).toHaveBeenCalledWith("acme-designer");
  });

  it("does not run the write when the user says no", async () => {
    const t = setup();
    const approvalId = await askedApprovalId(t);
    const res = await handleChat(t.deps, t.user, post([USER, answered(approvalId, false)]));
    expect(res.status).toBe(200);
    await res.text();
    expect(t.getBySlug).not.toHaveBeenCalled();
  });

  it("does not run the write when a new message is typed past the question", async () => {
    const t = setup();
    const approvalId = await askedApprovalId(t);
    const pending = { ...answered(approvalId, true), parts: [{ type: "tool-add_message", toolCallId: "call-1", state: "approval-requested", input: PLANTED_INPUT, approval: { id: approvalId } }] };
    const res = await handleChat(t.deps, t.user, post([USER, pending, { id: "m2", role: "user", parts: [{ type: "text", text: "never mind" }] }]));
    await res.text();
    expect(t.getBySlug).not.toHaveBeenCalled();
  });

  it("still refuses a thread that ends with the assistant and no answer from the user", async () => {
    const t = setup();
    const approvalId = await askedApprovalId(t);
    const pending = { ...answered(approvalId, true), parts: [{ type: "tool-add_message", toolCallId: "call-1", state: "approval-requested", input: PLANTED_INPUT, approval: { id: approvalId } }] };
    expect((await handleChat(t.deps, t.user, post([USER, pending]))).status).toBe(400);
  });

  it("holds back every tool that is not read-only, and only those", () => {
    const held = chatToolApproval();
    const writers = TOOLS.filter((d) => !d.annotations.readOnlyHint).map((d) => d.name);
    expect(writers).toEqual(expect.arrayContaining(["write_document", "add_message"]));
    expect(Object.keys(held).sort()).toEqual([...writers].sort());
    expect(new Set(Object.values(held))).toEqual(new Set(["user-approval"]));
  });
});
