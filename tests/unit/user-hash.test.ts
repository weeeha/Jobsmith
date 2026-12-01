import { describe, expect, it } from "vitest";
import { userHash } from "@/lib/account/user-hash";
import { userPrefix } from "@/lib/storage/keys";

describe("userHash", () => {
  it("is 16 lowercase hex characters and stable", () => {
    const id = "user-1";
    expect(userHash(id)).toMatch(/^[0-9a-f]{16}$/);
    expect(userHash(id)).toBe(userHash(id));
    expect(userHash("user-2")).not.toBe(userHash(id));
  });

  it("is the hash part of the storage key prefix Prep builds", () => {
    expect(userPrefix("user-1")).toBe(`u/${userHash("user-1")}/`);
  });
});
