import { describe, expect, it } from "vitest";
import { checkInviteCode } from "@/lib/auth/invite";

const code = "x".repeat(16);

describe("checkInviteCode", () => {
  it("needs nothing when no code is configured", () => {
    expect(checkInviteCode({ configured: null, provided: undefined })).toBe("not-required");
    expect(checkInviteCode({ configured: undefined, provided: "anything" })).toBe("not-required");
  });
  it("asks for the code, rejects a wrong one and accepts the right one", () => {
    expect(checkInviteCode({ configured: code, provided: undefined })).toBe("missing");
    expect(checkInviteCode({ configured: code, provided: "" })).toBe("missing");
    expect(checkInviteCode({ configured: code, provided: "y".repeat(16) })).toBe("wrong");
    expect(checkInviteCode({ configured: code, provided: "short" })).toBe("wrong");
    expect(checkInviteCode({ configured: code, provided: code })).toBe("ok");
  });
});
