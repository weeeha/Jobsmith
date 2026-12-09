import { describe, expect, it } from "vitest";
import { fingerprintOf } from "@/lib/debrief/fingerprint";

describe("fingerprintOf", () => {
  const base = { kind: "asked" as const, stageId: "stage-1", target: "Hello, World!" };
  it("is 16 lower-case hex characters and stable", () => {
    expect(fingerprintOf(base)).toMatch(/^[0-9a-f]{16}$/);
    expect(fingerprintOf(base)).toBe(fingerprintOf({ ...base }));
  });
  it("differs by stage id, kind and a null stage", () => {
    const f = fingerprintOf(base);
    expect(fingerprintOf({ ...base, stageId: "stage-2" })).not.toBe(f);
    expect(fingerprintOf({ ...base, stageId: null })).not.toBe(f);
    expect(fingerprintOf({ ...base, kind: "library" })).not.toBe(f);
  });
  it("is equal for text that normalizes alike", () => {
    expect(fingerprintOf({ ...base, target: "hello world" })).toBe(fingerprintOf(base));
  });
});
