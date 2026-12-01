import { describe, expect, it } from "vitest";
import { coverageCheck } from "@/lib/onboarding/coverage";

describe("coverageCheck", () => {
  const letters = (i: number) => String.fromCharCode(97 + Math.floor(i / 26)) + String.fromCharCode(97 + (i % 26));
  const source = Array.from({ length: 100 }, (_, i) => `term${letters(i)}`).join(" ");

  it("passes identical texts with coverage 1 and no extra words", () => {
    const result = coverageCheck(source, source);
    expect(result).toEqual({ ok: true, coverage: 1, extra: 0 });
  });

  it("fails when 20 percent of the source words are missing", () => {
    const list = source.split(" ");
    const cleaned = list.slice(0, 80).join(" ");
    const result = coverageCheck(source, cleaned);
    expect(result.coverage).toBeCloseTo(0.8, 5);
    expect(result.ok).toBe(false);
  });

  it("fails when 15 percent of the cleaned words are invented", () => {
    const list = source.split(" ");
    const invented = Array.from({ length: 18 }, (_, i) => `inventedword${"abcdefghijklmnopqrstuvwxyz"[i]}`);
    const cleaned = [...list, ...invented].join(" ");
    const result = coverageCheck(source, cleaned);
    expect(result.coverage).toBe(1);
    expect(result.extra).toBeGreaterThan(0.1);
    expect(result.ok).toBe(false);
  });

  it("passes at the edges: 85 percent kept and 10 percent extra", () => {
    const list = source.split(" ");
    const kept = list.slice(0, 85);
    const invented = Array.from({ length: 9 }, (_, i) => `inventedword${"abcdefghijklmnopqrstuvwxyz"[i]}`);
    const result = coverageCheck(source, [...kept, ...invented].join(" "));
    expect(result.coverage).toBeCloseTo(0.85, 5);
    expect(result.extra).toBeCloseTo(0.0957, 3);
    expect(result.ok).toBe(true);
  });

  it("ignores words under four letters, case and punctuation", () => {
    expect(coverageCheck("UX and design systems", "design, SYSTEMS! plus").ok).toBe(false);
    expect(coverageCheck("UX and design systems", "design SYSTEMS, ui of").ok).toBe(true);
    expect(coverageCheck("Led the redesign.", "led THE REDESIGN").coverage).toBe(1);
  });

  it("fails an empty source", () => {
    expect(coverageCheck("", "anything here").ok).toBe(false);
    expect(coverageCheck("a b c", "words here").ok).toBe(false);
  });

  it("counts letters outside ASCII", () => {
    expect(coverageCheck("Zürich Montréal", "zürich montréal").coverage).toBe(1);
  });
});
