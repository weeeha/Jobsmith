import { describe, expect, it } from "vitest";
import { signUpRateLimitRule } from "@/lib/auth/policy";

describe("signUpRateLimitRule", () => {
  it("allows 3 an hour with a client address and 20 in the shared bucket", () => {
    expect(signUpRateLimitRule(true)).toEqual({ window: 3600, max: 3 });
    expect(signUpRateLimitRule(false)).toEqual({ window: 3600, max: 20 });
  });
});
