// @vitest-environment jsdom
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { DetailModeSwitcher } from "@/components/detail-mode-switcher";
import { DETAIL_MODE_KEY, readDetailMode, useDetailMode, type DetailMode } from "@/lib/feed/detail-mode";

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

function Harness({ start = "overlay" }: { start?: DetailMode }) {
  const [mode, setMode] = React.useState<DetailMode>(start);
  return <DetailModeSwitcher value={mode} onChange={setMode} />;
}

const checked = () => screen.getAllByRole("radio").find((radio) => radio.getAttribute("aria-checked") === "true")?.getAttribute("aria-label");

describe("DetailModeSwitcher", () => {
  it("is a radio group named Detail view mode with three labelled options in order", () => {
    render(<Harness />);
    expect(screen.getByRole("radiogroup", { name: "Detail view mode" })).toBeTruthy();
    expect(screen.getAllByRole("radio").map((radio) => radio.getAttribute("aria-label"))).toEqual(["Pop-up", "Side overlay", "Full screen"]);
  });

  it("has one tab stop, on the chosen option", () => {
    render(<Harness />);
    expect(screen.getAllByRole("radio").map((radio) => radio.tabIndex)).toEqual([-1, 0, -1]);
  });

  it("moves and chooses at once with the arrow keys, wrapping at both ends", () => {
    render(<Harness />);
    const group = screen.getByRole("radiogroup");
    fireEvent.keyDown(group, { key: "ArrowRight" });
    expect(checked()).toBe("Full screen");
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Full screen");
    fireEvent.keyDown(group, { key: "ArrowRight" });
    expect(checked()).toBe("Pop-up");
    fireEvent.keyDown(group, { key: "ArrowLeft" });
    expect(checked()).toBe("Full screen");
    fireEvent.keyDown(group, { key: "ArrowUp" });
    expect(checked()).toBe("Side overlay");
    fireEvent.keyDown(group, { key: "ArrowDown" });
    expect(checked()).toBe("Full screen");
  });

  it("jumps to the ends with Home and End", () => {
    render(<Harness />);
    const group = screen.getByRole("radiogroup");
    fireEvent.keyDown(group, { key: "Home" });
    expect(checked()).toBe("Pop-up");
    fireEvent.keyDown(group, { key: "End" });
    expect(checked()).toBe("Full screen");
  });

  it("chooses on click", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("radio", { name: "Pop-up" }));
    expect(checked()).toBe("Pop-up");
  });
});

describe("the remembered mode", () => {
  it("defaults to side overlay and ignores a value it does not know", () => {
    expect(readDetailMode()).toBe("overlay");
    window.localStorage.setItem(DETAIL_MODE_KEY, "sideways");
    expect(readDetailMode()).toBe("overlay");
  });

  it("is saved under one key and survives a reload (a fresh read)", () => {
    const { result } = renderHook(() => useDetailMode());
    act(() => result.current[1]("fullscreen"));
    expect(result.current[0]).toBe("fullscreen");
    expect(window.localStorage.getItem(DETAIL_MODE_KEY)).toBe("fullscreen");
    const again = renderHook(() => useDetailMode());
    expect(again.result.current[0]).toBe("fullscreen");
  });
});
