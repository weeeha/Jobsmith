import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ billing: true, seen: [] as { cookie: string | null }[] }));
vi.mock("@/lib/hosted/features", () => ({ features: () => ({ billing: state.billing }) }));
vi.mock("@/lib/billing/webhook-run", () => ({
  runWebhook: async (request: Request) => {
    state.seen.push({ cookie: request.headers.get("cookie") });
    return new Response(null, { status: request.headers.get("x-fake-signature") ? 200 : 401 });
  },
}));

import { POST } from "@/app/api/billing/webhook/route";

const call = (headers: HeadersInit = {}) =>
  POST(new Request("https://jobs.northwind.example/api/billing/webhook", { method: "POST", body: "{}", headers }));

describe("POST /api/billing/webhook", () => {
  beforeEach(() => {
    state.billing = true;
    state.seen = [];
  });

  it("is a 404 with billing off and never loads the handler", async () => {
    state.billing = false;
    expect((await call({ "x-fake-signature": "t=1,v1=a" })).status).toBe(404);
    expect(state.seen).toHaveLength(0);
  });

  it("answers its own 401 or 200 with no cookie, never a redirect", async () => {
    const unsigned = await call();
    expect(unsigned.status).toBe(401);
    expect(unsigned.headers.get("location")).toBeNull();
    expect((await call({ "x-fake-signature": "t=1,v1=a" })).status).toBe(200);
    expect(state.seen.every((s) => s.cookie === null)).toBe(true);
  });
});
