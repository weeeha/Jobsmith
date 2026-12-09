// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { ACCENTS, DEFAULT_LOOK, DENSITIES, LOOK_SCRIPT, LOOK_STORAGE_KEY, parseLook, setLook, useLook } from "@/lib/look";

function clearRoot() {
  delete document.documentElement.dataset.density;
  delete document.documentElement.dataset.accent;
}

beforeEach(() => {
  localStorage.clear();
  clearRoot();
});
afterEach(() => {
  localStorage.clear();
  clearRoot();
});

describe("parseLook", () => {
  it("falls back to compact and black when nothing is stored", () => {
    expect(parseLook(null)).toEqual({ density: "compact", accent: "black" });
  });

  it("keeps known values", () => {
    expect(parseLook('{"density":"spacious","accent":"orange"}')).toEqual({ density: "spacious", accent: "orange" });
  });

  it("drops unknown or broken values field by field", () => {
    expect(parseLook('{"density":"huge","accent":"blue"}')).toEqual({ density: "compact", accent: "blue" });
    expect(parseLook('{"density":"spacious","accent":"#ff0000"}')).toEqual({ density: "spacious", accent: "black" });
    expect(parseLook("not json")).toEqual(DEFAULT_LOOK);
    expect(parseLook("[1,2]")).toEqual(DEFAULT_LOOK);
  });
});

describe("LOOK_SCRIPT", () => {
  it("is written with the same key, values and default as the constants", () => {
    expect(LOOK_SCRIPT).toContain(`localStorage.getItem(${JSON.stringify(LOOK_STORAGE_KEY)})`);
    expect(LOOK_SCRIPT).toContain(JSON.stringify(DENSITIES));
    expect(LOOK_SCRIPT).toContain(JSON.stringify(ACCENTS));
    expect(LOOK_SCRIPT).toContain(`d={density:${JSON.stringify(DEFAULT_LOOK.density)},accent:${JSON.stringify(DEFAULT_LOOK.accent)}}`);
  });

  it("keeps every stored value it accepts", () => {
    for (const density of DENSITIES) {
      for (const accent of ACCENTS) {
        localStorage.setItem(LOOK_STORAGE_KEY, JSON.stringify({ density, accent }));
        new Function(LOOK_SCRIPT)();
        expect([document.documentElement.dataset.density, document.documentElement.dataset.accent]).toEqual([density, accent]);
      }
    }
  });

  it("writes the stored look to <html> before React runs", () => {
    localStorage.setItem(LOOK_STORAGE_KEY, '{"density":"spacious","accent":"blue"}');
    new Function(LOOK_SCRIPT)();
    expect(document.documentElement.dataset.density).toBe("spacious");
    expect(document.documentElement.dataset.accent).toBe("blue");
  });

  it("writes the default when the stored value is unknown", () => {
    localStorage.setItem(LOOK_STORAGE_KEY, '{"density":"huge","accent":"pink"}');
    new Function(LOOK_SCRIPT)();
    expect(document.documentElement.dataset.density).toBe("compact");
    expect(document.documentElement.dataset.accent).toBe("black");
  });
});

describe("setLook and useLook", () => {
  it("saves a change, paints <html> and updates every reader", () => {
    const { result } = renderHook(() => useLook());
    expect(result.current).toEqual(DEFAULT_LOOK);

    act(() => setLook({ accent: "orange" }));
    expect(result.current).toEqual({ density: "compact", accent: "orange" });
    expect(document.documentElement.dataset.accent).toBe("orange");

    act(() => setLook({ density: "spacious" }));
    expect(result.current).toEqual({ density: "spacious", accent: "orange" });
    expect(document.documentElement.dataset.density).toBe("spacious");
    expect(JSON.parse(localStorage.getItem(LOOK_STORAGE_KEY) ?? "{}")).toEqual({ density: "spacious", accent: "orange" });
  });

  it("follows a change made in another tab", () => {
    const { result } = renderHook(() => useLook());
    act(() => {
      localStorage.setItem(LOOK_STORAGE_KEY, '{"density":"spacious","accent":"blue"}');
      window.dispatchEvent(new StorageEvent("storage", { key: LOOK_STORAGE_KEY }));
    });
    expect(result.current).toEqual({ density: "spacious", accent: "blue" });
    expect(document.documentElement.dataset.accent).toBe("blue");
  });
});
