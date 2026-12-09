import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { z } from "zod";
import { driverFromConfig, openAiCompatibleProbe, OPENAI_COMPATIBLE_PROVIDER_OPTIONS } from "@/lib/ai/index";
import type { AiConfig } from "@/lib/ai/config";
import type { AiRequest } from "@/lib/ai/driver";

// A stand-in for llama-server on the loopback interface: it answers the model
// list and chat completions the way an OpenAI-compatible server does, and
// keeps every request body so the tests can read what the driver sent.
type Mode = "json" | "markdown" | "models-down" | "slow-chat" | "not-json";

let server: Server;
let baseUrl: string;
let mode: Mode = "json";
let chatBodies: Record<string, unknown>[] = [];
let authHeaders: (string | undefined)[] = [];

function completion(content: string) {
  return {
    id: "chatcmpl-1",
    object: "chat.completion",
    created: 1,
    model: "served-model",
    choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
    usage: { prompt_tokens: 42, completion_tokens: 7, total_tokens: 49 },
  };
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  authHeaders.push(req.headers.authorization);
  if (req.method === "GET" && req.url === "/v1/models") {
    if (mode === "models-down") {
      res.writeHead(503).end();
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ object: "list", data: [{ id: "served-model" }] }));
    return;
  }
  if (req.method === "POST" && req.url === "/v1/chat/completions") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    chatBodies.push(JSON.parse(raw) as Record<string, unknown>);
    if (mode === "slow-chat") return; // never answers; the request's timeout must fire
    const content =
      mode === "markdown"
        ? "# Fit brief\n\nA short brief."
        : mode === "not-json"
          ? "Sure! The company is Northwind."
          : JSON.stringify({ companyName: "Northwind Traders", roleTitle: "Product Designer" });
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(completion(content)));
    return;
  }
  res.writeHead(404).end();
}

beforeAll(async () => {
  server = createServer((req, res) => void handle(req, res));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  mode = "json";
  chatBodies = [];
  authHeaders = [];
});

function config(overrides: Partial<Extract<AiConfig, { provider: "openai-compatible" }>> = {}): AiConfig {
  return { provider: "openai-compatible", model: "qwen4-35b-a3b", modelWrite: "qwen4-35b-a3b", baseUrl, apiKey: undefined, ...overrides };
}

const schema = z.object({ companyName: z.string().nullable(), roleTitle: z.string().nullable() });

function request(overrides: Partial<AiRequest<unknown>> = {}): AiRequest<unknown> {
  return {
    task: "extract_posting",
    schema,
    instructions: "Read the posting.",
    prompt: "<posting>\nNorthwind Traders is hiring a Product Designer.\n</posting>",
    maxOutputTokens: 400,
    timeoutMs: 5_000,
    userId: "user-should-never-appear",
    ...overrides,
  } as AiRequest<unknown>;
}

describe("driverFromConfig: openai-compatible", () => {
  it("names the driver and its model", () => {
    const driver = driverFromConfig(config());
    expect(driver.name).toBe("openai-compatible");
    expect(driver.modelId).toBe("qwen4-35b-a3b");
  });

  it("parses a structured reply and reports the configured model id and usage", async () => {
    const result = await driverFromConfig(config()).generate(request());
    expect(result).toEqual({
      ok: true,
      data: {
        object: { companyName: "Northwind Traders", roleTitle: "Product Designer" },
        modelId: "qwen4-35b-a3b",
        usage: { inputTokens: 42, outputTokens: 7 },
      },
    });
  });

  it("sends the schema as json_schema, turns thinking off, and never sends the user id", async () => {
    await driverFromConfig(config()).generate(request());
    expect(chatBodies).toHaveLength(1);
    const body = chatBodies[0];
    expect(body.model).toBe("qwen4-35b-a3b");
    expect(body.max_tokens).toBe(400);
    expect(body.chat_template_kwargs).toEqual({ enable_thinking: false });
    expect(body.response_format).toMatchObject({ type: "json_schema", json_schema: { strict: true } });
    expect(JSON.stringify((body.response_format as { json_schema: { schema: unknown } }).json_schema.schema)).toContain("companyName");
    expect(JSON.stringify(body)).not.toContain("user-should-never-appear");
    expect(OPENAI_COMPATIBLE_PROVIDER_OPTIONS.openaiCompatible.chat_template_kwargs.enable_thinking).toBe(false);
  });

  it("writes markdown with the write model and thinking off", async () => {
    mode = "markdown";
    const result = await driverFromConfig(config({ modelWrite: "qwen-writer" })).writeMarkdown({
      task: "fit_brief",
      instructions: "Write a brief.",
      prompt: "x",
      maxOutputTokens: 2_000,
      timeoutMs: 5_000,
      userId: "u",
    });
    expect(result).toMatchObject({ ok: true, data: { text: "# Fit brief\n\nA short brief.", modelId: "qwen-writer" } });
    expect(chatBodies[0]).toMatchObject({ model: "qwen-writer", chat_template_kwargs: { enable_thinking: false } });
    expect(chatBodies[0].response_format).toBeUndefined();
  });

  it("sends AI_API_KEY as a bearer token to the probe and the call", async () => {
    await driverFromConfig(config({ apiKey: "sk-local" })).generate(request());
    expect(authHeaders).toEqual(["Bearer sk-local", "Bearer sk-local"]);
  });

  it("gives ai_bad_output when the reply is not the schema's JSON", async () => {
    mode = "not-json";
    const result = await driverFromConfig(config()).generate(request());
    expect(result).toMatchObject({ ok: false, code: "ai_bad_output" });
  });

  it("gives ai_timeout when the server takes the slot and never answers", async () => {
    mode = "slow-chat";
    const started = Date.now();
    const result = await driverFromConfig(config()).generate(request({ timeoutMs: 300 }));
    expect(result).toMatchObject({ ok: false, code: "ai_timeout" });
    expect(Date.now() - started).toBeLessThan(3_000);
  });

  it("fails at once with ai_error, sending no posting, when the server says it is not ready", async () => {
    mode = "models-down";
    const result = await driverFromConfig(config()).generate(request());
    expect(result).toMatchObject({ ok: false, code: "ai_error" });
    expect(chatBodies).toHaveLength(0);
  });

  it("fails fast with ai_error when nothing listens at the base URL", async () => {
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, "127.0.0.1", resolve));
    const port = (closed.address() as AddressInfo).port;
    await new Promise<void>((resolve) => closed.close(() => resolve()));
    const started = Date.now();
    const result = await driverFromConfig(config({ baseUrl: `http://127.0.0.1:${port}/v1` })).generate(request({ timeoutMs: 20_000 }));
    expect(result).toMatchObject({ ok: false, code: "ai_error" });
    expect(Date.now() - started).toBeLessThan(2_500);
  });
});

describe("openAiCompatibleProbe", () => {
  it("says yes to a server that lists its models", async () => {
    expect(await openAiCompatibleProbe(baseUrl, undefined)()).toBe(true);
  });

  it("says no within its timeout when the model list hangs", async () => {
    const hanging = createServer(() => {});
    await new Promise<void>((resolve) => hanging.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${(hanging.address() as AddressInfo).port}/v1`;
    const started = Date.now();
    expect(await openAiCompatibleProbe(url, undefined, fetch, 200)()).toBe(false);
    expect(Date.now() - started).toBeLessThan(1_500);
    hanging.closeAllConnections();
    await new Promise<void>((resolve) => hanging.close(() => resolve()));
  });
});
