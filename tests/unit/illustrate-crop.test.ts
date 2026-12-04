import { describe, expect, it } from "vitest";
import { CROP_MAX_ZOOM, cropRect } from "@/lib/illustrate/crop";

describe("cropRect", () => {
  it("takes the largest centred square at zoom 1", () => {
    expect(cropRect(2000, 1000, 1, 0.5, 0.5)).toEqual({ sx: 500, sy: 0, side: 1000 });
  });
  it("takes a smaller square when zoomed, anchored by px and py", () => {
    expect(cropRect(1000, 1000, 2, 0, 1)).toEqual({ sx: 0, sy: 500, side: 500 });
  });
  it("clamps zoom and position", () => {
    const r = cropRect(1000, 1000, 99, 5, -3);
    expect(r.side).toBe(1000 / CROP_MAX_ZOOM);
    expect(r.sx).toBe(750);
    expect(r.sy).toBe(0);
  });
});
