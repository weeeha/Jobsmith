import { describe, expect, it } from "vitest";
import { fallbackPalette } from "@/lib/illustrate/band";
import type { Scene } from "@/lib/illustrate/scene";

const scene: Scene = {
  place: "a hill",
  metaphor: "a designer sketching on a robot's palm",
  scale: "small",
  palette: ["#c2410c", "#44403c", "#f5f5f4"],
  mood: "warm",
  outfit: "apron",
  props: "none",
};

const HEX = /^#[0-9a-f]{6}$/;

describe("fallbackPalette", () => {
  it("returns the scene's own palette when there is a scene", () => {
    expect(fallbackPalette(scene, "Acme")).toEqual(scene.palette);
  });

  it("derives three hex colours from the name when there is no scene", () => {
    const palette = fallbackPalette(null, "Acme");
    expect(palette).toHaveLength(3);
    for (const colour of palette) expect(colour).toMatch(HEX);
  });

  it("is stable across calls and ignores letter case and surrounding space", () => {
    expect(fallbackPalette(null, "Acme")).toEqual(fallbackPalette(null, "Acme"));
    expect(fallbackPalette(null, "  ACME ")).toEqual(fallbackPalette(null, "acme"));
  });

  it("gives different companies different palettes", () => {
    const names = ["Acme", "Northwind Traders", "Lumen Health", "Globex", "Initech", "Umbrella"];
    const distinct = new Set(names.map((name) => fallbackPalette(null, name).join()));
    expect(distinct.size).toBeGreaterThanOrEqual(5);
  });

  it("keeps the derived colours light enough to sit behind the solid title card", () => {
    for (const name of ["Acme", "Globex", "Initech", "", "Zeta 9"]) {
      for (const colour of fallbackPalette(null, name)) {
        const [r, g, b] = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16) / 255);
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        expect(luma).toBeGreaterThan(0.3);
        expect(luma).toBeLessThan(0.95);
      }
    }
  });

  it("falls back to the derived palette when a stored scene palette is not three hex colours", () => {
    const broken = { ...scene, palette: ["red", "#fff", "#c2410c"] } as unknown as Scene;
    expect(fallbackPalette(broken, "Acme")).toEqual(fallbackPalette(null, "Acme"));
  });
});
