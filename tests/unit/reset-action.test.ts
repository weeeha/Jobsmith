import { describe, expect, it, vi } from "vitest";
import { resetPasswordWithToken, RESET_ANSWER, EXPIRED_LINK_MESSAGE } from "@/lib/auth/reset-action";

describe("resetPasswordWithToken", () => {
  it("refuses a short password before calling the library", async () => {
    const resetPassword = vi.fn();
    const result = await resetPasswordWithToken({ token: "t", password: "elevenchars" }, { resetPassword });
    expect(result).toMatchObject({ ok: false, code: "invalid", message: "Use at least 12 characters." });
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it("answers an unusable token with the expired-link text", async () => {
    const result = await resetPasswordWithToken(
      { token: "used", password: "a long enough password" },
      { resetPassword: async () => { throw new Error("INVALID_TOKEN"); } },
    );
    expect(result).toMatchObject({ ok: false, code: "expired", message: EXPIRED_LINK_MESSAGE });
    expect(EXPIRED_LINK_MESSAGE).toBe("This link has expired. Ask for a new one.");
  });

  it("returns done after the library accepts it", async () => {
    const resetPassword = vi.fn(async () => {});
    const result = await resetPasswordWithToken({ token: "good", password: "a long enough password" }, { resetPassword });
    expect(result).toEqual({ ok: true, data: { done: true } });
    expect(resetPassword).toHaveBeenCalledWith("good", "a long enough password");
  });

  it("uses the contract answer text", () => {
    expect(RESET_ANSWER).toBe("If an account exists, a link is on its way");
  });
});
