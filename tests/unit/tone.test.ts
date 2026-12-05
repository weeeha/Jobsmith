import { describe, expect, it } from "vitest";

import { TONES, toneFor } from "@/lib/tone";

describe("toneFor", () => {
  it("always picks one of the tones", () => {
    for (const seed of ["", "a", "c1", "00000000-0000-0000-0000-000000000000", "Acme Robotics"]) {
      expect(TONES).toContain(toneFor(seed));
    }
  });

  it("is stable for the same seed", () => {
    expect(toneFor("company-42")).toBe(toneFor("company-42"));
  });

  it("spreads ordinary ids over every tone", () => {
    const seen = new Set(Array.from({ length: 50 }, (_, i) => toneFor(`company-${i}`)));
    expect(seen.size).toBe(TONES.length);
  });
});
