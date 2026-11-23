import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

const base = {
  DATABASE_URL: "postgres://postgres:postgres@localhost:5432/jobsmith",
  BETTER_AUTH_SECRET: "x".repeat(32),
  APP_URL: "http://localhost:3000",
};

async function load(env: Record<string, string>) {
  vi.resetModules();
  for (const [k, v] of Object.entries({ ...base, HOSTED: "", ...env })) vi.stubEnv(k, v);
  return import("@/lib/credits/meter");
}

describe("getMeter", () => {
  it("is freeMeter with HOSTED unset", async () => {
    const m = await load({});
    expect(m.getMeter()).toBe(m.freeMeter);
  });

  it("is the database meter, memoized, when hosted (non-strict test run)", async () => {
    const m = await load({ HOSTED: "true", NODE_ENV: "test" });
    const meter = m.getMeter();
    expect(meter).not.toBe(m.freeMeter);
    expect(m.getMeter()).toBe(meter);
  });
});
