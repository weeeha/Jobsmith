import { afterEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import { freeMeter, getMeter } from "@/lib/credits/meter";

// Any property read on this handle fails the test: the free meter must not touch the database.
const untouchable = new Proxy(
  {},
  {
    get(_target, property) {
      throw new Error(`the free meter touched db.${String(property)}`);
    },
  },
) as unknown as Db;

const now = new Date("2026-11-22T10:00:00Z");

afterEach(() => vi.unstubAllEnvs());

describe("freeMeter", () => {
  it("reserves nothing and never touches the database", async () => {
    const result = await freeMeter.reserve(untouchable, { userId: "u1", task: "fit_brief", now });
    expect(result).toEqual({ ok: true, data: { reservationId: "free", credits: 0 } });
  });

  it("refunds nothing", async () => {
    const result = await freeMeter.refund(untouchable, { userId: "u1", ref: { generationId: "g1" }, now });
    expect(result).toEqual({ ok: true, data: { refunded: 0 } });
  });

  it("is what getMeter returns with HOSTED unset", () => {
    vi.stubEnv("DATABASE_URL", "postgres://postgres:postgres@localhost:5432/jobsmith");
    vi.stubEnv("BETTER_AUTH_SECRET", "x".repeat(32));
    vi.stubEnv("APP_URL", "http://localhost:3000");
    vi.stubEnv("HOSTED", "");
    expect(getMeter()).toBe(freeMeter);
  });
});
