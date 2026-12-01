import { beforeEach, describe, expect, it, vi } from "vitest";
import { bearerMatches } from "@/lib/jobs/auth";

const state = vi.hoisted(() => ({ secret: undefined as string | undefined, ran: 0 }));
vi.mock("@/lib/env", () => ({ env: () => ({ CRON_SECRET: state.secret }) }));
vi.mock("@/lib/jobs/run", () => ({
  runTickNow: async () => {
    state.ran += 1;
    return { runPendingDeletions: 2 };
  },
}));

import { GET, POST } from "@/app/api/jobs/tick/route";

const secret = "s".repeat(32);
const call = (headers: HeadersInit = {}) =>
  POST(new Request("https://jobs.northwind.example/api/jobs/tick", { method: "POST", headers }));

describe("bearerMatches", () => {
  it("matches only the exact secret in a Bearer header", () => {
    expect(bearerMatches(`Bearer ${secret}`, secret)).toBe(true);
    expect(bearerMatches(`Bearer ${secret}x`, secret)).toBe(false);
    expect(bearerMatches(`Bearer short`, secret)).toBe(false);
    expect(bearerMatches(secret, secret)).toBe(false);
    expect(bearerMatches(null, secret)).toBe(false);
    expect(bearerMatches("Bearer ", secret)).toBe(false);
  });
});

describe("POST /api/jobs/tick", () => {
  beforeEach(() => {
    state.secret = secret;
    state.ran = 0;
  });

  it("is a 404 when CRON_SECRET is unset, even with a header", async () => {
    state.secret = undefined;
    expect((await call({ authorization: `Bearer ${secret}` })).status).toBe(404);
    expect(state.ran).toBe(0);
  });

  it("is its own 401 for a missing or wrong bearer, never a redirect", async () => {
    for (const headers of [{}, { authorization: "Bearer nope" }, { authorization: `Basic ${secret}` }] as Record<string, string>[]) {
      const response = await call(headers);
      expect(response.status).toBe(401);
      expect(response.headers.get("location")).toBeNull();
    }
    expect(state.ran).toBe(0);
  });

  it("runs the tick for the right bearer and returns the counts", async () => {
    const response = await call({ authorization: `Bearer ${secret}` });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ steps: { runPendingDeletions: 2 } });
    expect(state.ran).toBe(1);
  });

  it("answers Vercel's GET the same way", async () => {
    const ok = await GET(new Request("https://x/api/jobs/tick", { headers: { authorization: `Bearer ${secret}` } }));
    expect(ok.status).toBe(200);
    expect((await GET(new Request("https://x/api/jobs/tick"))).status).toBe(401);
  });
});
