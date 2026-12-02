// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { Stress } from "@/components/speak/stress";

afterEach(cleanup);

describe("Stress", () => {
  it("bolds the capital syllable and renders lower case", () => {
    const { container } = render(<Stress respelling="STAKE-hold-er" />);
    const root = container.firstElementChild!;
    expect(root.textContent).toBe("stake-hold-er");
    expect([...root.querySelectorAll("b")].map((b) => b.textContent)).toEqual(["stake"]);
    expect(root.getAttribute("aria-label")).toBe("stake (stressed) hold er");
  });

  it("a stress in the middle and a respelling with no capitals", () => {
    const { container, rerender } = render(<Stress respelling="fa-CIL-i-tate" />);
    expect([...container.querySelectorAll("b")].map((b) => b.textContent)).toEqual(["cil"]);
    rerender(<Stress respelling="sweet" />);
    expect(container.querySelectorAll("b")).toHaveLength(0);
    expect(container.textContent).toBe("sweet");
  });
});
