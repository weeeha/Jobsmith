import { describe, expect, it } from "vitest";
import { makeTestDb } from "../helpers/db";
import { takeToken } from "@/lib/auth/rate-key";

const HOUR = 3_600_000;
const t0 = new Date("2026-12-01T10:00:00Z");

describe("takeToken", () => {
  it("allows max calls in a window, then refuses, then resets after the window", async () => {
    const { db, close } = await makeTestDb();
    try {
      const input = { key: "signup:ip:1", max: 3, windowMs: HOUR, now: t0 };
      expect(await takeToken(db, input)).toBe(true);
      expect(await takeToken(db, input)).toBe(true);
      expect(await takeToken(db, input)).toBe(true);
      expect(await takeToken(db, input)).toBe(false);
      expect(await takeToken(db, { ...input, now: new Date(t0.getTime() + HOUR - 1) })).toBe(false);
      expect(await takeToken(db, { ...input, now: new Date(t0.getTime() + HOUR + 1) })).toBe(true);
    } finally {
      await close();
    }
  });

  it("keeps keys apart", async () => {
    const { db, close } = await makeTestDb();
    try {
      const base = { max: 1, windowMs: HOUR, now: t0 };
      expect(await takeToken(db, { ...base, key: "a" })).toBe(true);
      expect(await takeToken(db, { ...base, key: "b" })).toBe(true);
      expect(await takeToken(db, { ...base, key: "a" })).toBe(false);
    } finally {
      await close();
    }
  });

  it("lets exactly max of four parallel calls through", async () => {
    const { db, close } = await makeTestDb();
    try {
      const input = { key: "parallel", max: 3, windowMs: HOUR, now: t0 };
      const results = await Promise.all([1, 2, 3, 4].map(() => takeToken(db, input)));
      expect(results.filter(Boolean)).toHaveLength(3);
    } finally {
      await close();
    }
  });
});
