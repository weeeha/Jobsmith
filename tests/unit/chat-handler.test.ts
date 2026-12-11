import { describe, expect, it, vi } from "vitest";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import { handleChat, type ChatDeps } from "@/lib/chat/handler";
import { fakeChatModel } from "@/lib/chat/fake-model";
import type { Meter } from "@/lib/credits/meter";
import type { BridgeDeps } from "@/lib/bridge/auth";
import type { Scoped } from "@/lib/db/scoped";

const NOW = new Date("2026-12-10T12:00:00Z");

function bridge(): BridgeDeps {
  return {
    db: {} as BridgeDeps["db"],
    now: () => NOW,
    revalidate: () => undefined,
    requestId: () => "req-1",
  };
}

function scoped(jobs: number): Scoped {
  const summaries = Array.from({ length: jobs }, (_, i) => ({
    slug: `job-${i}`,
    companyName: "Acme",
    roleTitle: "Designer",
    status: "active",
    stage: { kind: "applied", label: "Applied" },
    fitScore: null,
    nextAction: null,
    nextActionAt: null,
    updatedAt: NOW,
  }));
  return { userId: "u1", opportunity: { listSummaries: vi.fn(async () => summaries) } } as unknown as Scoped;
}

function deps(overrides: Partial<ChatDeps> = {}): ChatDeps {
  return { model: { model: fakeChatModel(), modelId: "fake-chat" }, bridge: bridge(), now: () => NOW, ...overrides };
}

function userMessage(text: string, id = "m1") {
  return { id, role: "user", parts: [{ type: "text", text }] };
}

function post(body: unknown): Request {
  return new Request("http://localhost/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

// The UI message stream as sent: the joined text deltas, plus every chunk type
// and tool name, so a test can match words without caring how they were split.
async function readStream(res: Response): Promise<{ text: string; raw: string }> {
  const raw = await res.text();
  let text = "";
  for (const line of raw.split("\n")) {
    if (!line.startsWith("data: {")) continue;
    const chunk = JSON.parse(line.slice(6)) as { type: string; delta?: string; errorText?: string };
    if (chunk.type === "text-delta") text += chunk.delta ?? "";
    if (chunk.type === "error") text += chunk.errorText ?? "";
  }
  return { text, raw };
}

function meterStub(reserve: Meter["reserve"]): Meter & { refund: ReturnType<typeof vi.fn> } {
  return { reserve, refund: vi.fn(async () => ({ ok: true as const, data: { refunded: 1 } })) } as unknown as Meter & {
    refund: ReturnType<typeof vi.fn>;
  };
}

describe("handleChat", () => {
  it("says AI is off when no model is configured", async () => {
    const res = await handleChat(deps({ model: null }), { id: "u1", s: scoped(0) }, post({ messages: [userMessage("hi")] }));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: "ai_off" });
  });

  it("refuses a body that is not JSON, has no messages or does not end with the user", async () => {
    const user = { id: "u1", s: scoped(0) };
    expect((await handleChat(deps(), user, post("{nope"))).status).toBe(400);
    expect((await handleChat(deps(), user, post({ messages: [] }))).status).toBe(400);
    const assistantLast = { messages: [userMessage("hi"), { id: "a1", role: "assistant", parts: [{ type: "text", text: "hello" }] }] };
    expect((await handleChat(deps(), user, post(assistantLast))).status).toBe(400);
  });

  it("streams the fake model's reply", async () => {
    const res = await handleChat(deps(), { id: "u1", s: scoped(0) }, post({ messages: [userMessage("hello there")] }));
    expect(res.status).toBe(200);
    const { text } = await readStream(res);
    expect(text).toContain("demo model");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("runs a tool for the signed-in user and answers from its result", async () => {
    const s = scoped(2);
    const res = await handleChat(deps(), { id: "u1", s }, post({ messages: [userMessage("how many jobs do I have")], page: "/board" }));
    const { text, raw } = await readStream(res);
    expect(s.opportunity.listSummaries).toHaveBeenCalledWith("active");
    expect(raw).toContain("list_jobs");
    expect(text).toContain("You have 2 active jobs");
  });

  it("answers a refused reservation with the plain refusal sentence and never calls the model", async () => {
    const doStream = vi.fn();
    const model = { ...fakeChatModel(), doStream } as unknown as LanguageModelV4;
    const meter = meterStub(async () => ({ ok: false, code: "no_credits", message: "no_credits" }));
    const res = await handleChat(deps({ meter, model: { model, modelId: "x" } }), { id: "u1", s: scoped(0) }, post({ messages: [userMessage("hi")] }));
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({ error: "no_credits", message: expect.stringContaining("out of credits") });
    expect(doStream).not.toHaveBeenCalled();
  });

  it("charges one chat credit and refunds it when the model fails", async () => {
    const failing = {
      ...fakeChatModel(),
      async doStream() {
        throw new Error("provider down");
      },
    } as LanguageModelV4;
    const reserve = vi.fn(async () => ({ ok: true as const, data: { reservationId: "r1", credits: 1 } }));
    const meter = meterStub(reserve);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const res = await handleChat(deps({ meter, model: { model: failing, modelId: "x" } }), { id: "u1", s: scoped(0) }, post({ messages: [userMessage("hi")] }));
    const { text, raw } = await readStream(res);
    spy.mockRestore();
    expect(reserve).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ task: "chat", userId: "u1" }));
    expect(meter.refund).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ ref: { reservationId: "r1" } }));
    expect(text).toContain("could not answer");
    expect(raw).not.toContain("provider down");
  });
});
