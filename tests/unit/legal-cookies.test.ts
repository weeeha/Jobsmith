import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ALLOWED_COOKIES, isAllowedCookie } from "@/lib/legal/cookies";

describe("cookie allowlist", () => {
  it("holds the Better Auth names, with and without the secure prefix", () => {
    expect(isAllowedCookie("better-auth.session_token")).toBe(true);
    expect(isAllowedCookie("__Secure-better-auth.session_token")).toBe(true);
    expect(isAllowedCookie("better-auth.session_data")).toBe(true);
    expect(isAllowedCookie("_ga")).toBe(false);
    expect(isAllowedCookie("")).toBe(false);
  });

  it("matches every cookie the installed library creates", () => {
    const file = path.join(process.cwd(), "node_modules/better-auth/dist/cookies/index.mjs");
    expect(existsSync(file)).toBe(true);
    const source = readFileSync(file, "utf8");
    const created = [...source.matchAll(/createCookie\("([a-z_]+)"/g)].map((m) => m[1]);
    expect(created.length).toBeGreaterThan(0);
    for (const name of created) {
      expect(ALLOWED_COOKIES, name).toContain(`better-auth.${name}`);
    }
  });
});
