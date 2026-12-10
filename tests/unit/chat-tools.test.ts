import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { chatTools, toolResultFor } from "@/lib/chat/tools";
import { TOOLS } from "@/lib/mcp/tools";
import type { ToolContext, ToolDefinition } from "@/lib/mcp/registry";
import { chatInstructions, pageFromPath } from "@/lib/chat/instructions";

const ctx = { s: {}, deps: {}, requestId: "req-9", now: new Date("2026-12-10T00:00:00Z") } as unknown as ToolContext;
const options = { toolCallId: "c1", messages: [], context: {} } as never;

describe("chatTools", () => {
  it("offers exactly the MCP endpoint's tools", () => {
    expect(Object.keys(chatTools(ctx)).sort()).toEqual(TOOLS.map((t) => t.name).sort());
  });

  it("turns a thrown handler into server_error with the request id only", async () => {
    const boom: ToolDefinition = {
      name: "boom",
      title: "Boom",
      description: "Throws.",
      input: z.object({}),
      output: null,
      annotations: { readOnlyHint: true, openWorldHint: false },
      handler: vi.fn(async () => {
        throw new Error("secret SQL");
      }),
    };
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await chatTools(ctx, [boom]).boom!.execute!({}, options);
    spy.mockRestore();
    expect(result).toEqual({ error: "server_error", message: expect.stringContaining("req-9") });
    expect(JSON.stringify(result)).not.toContain("secret");
  });
});

describe("toolResultFor", () => {
  it("passes structured results, wraps text and keeps refusals readable", () => {
    expect(toolResultFor({ ok: true, structured: { jobs: [] } })).toEqual({ jobs: [] });
    expect(toolResultFor({ ok: true, text: "hi" })).toEqual({ text: "hi" });
    expect(toolResultFor({ ok: true })).toEqual({ ok: true });
    expect(toolResultFor({ ok: false, code: "not_found", message: "No job." })).toEqual({ error: "not_found", message: "No job." });
  });
});

describe("page context", () => {
  it("reads the job slug from a job page and names the other pages", () => {
    expect(pageFromPath("/jobs/acme-designer")).toEqual({ name: "a job page", jobSlug: "acme-designer" });
    expect(pageFromPath("/jobs/acme-designer/drill?x=1")).toEqual({ name: "a job page", jobSlug: "acme-designer" });
    expect(pageFromPath("/board")).toEqual({ name: "the Board", jobSlug: null });
    expect(pageFromPath("/")).toEqual({ name: "Home", jobSlug: null });
    expect(pageFromPath("/nowhere")).toEqual({ name: "a page", jobSlug: null });
    expect(pageFromPath(undefined)).toEqual({ name: "Home", jobSlug: null });
  });

  it("points the model at the job on screen and keeps the MCP rules", () => {
    const text = chatInstructions({ name: "a job page", jobSlug: "acme-designer" }, new Date("2026-12-10T00:00:00Z"));
    expect(text).toContain("acme-designer");
    expect(text).toContain("get_job_context");
    expect(text).toContain("cannot send a message");
    expect(text).toContain("2026-12-10");
  });
});
