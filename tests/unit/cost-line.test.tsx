// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { CostLine, costLineText } from "@/components/credits/cost-line";

afterEach(cleanup);

describe("costLineText", () => {
  it("reads like the spec: credits, a comma, what is left", () => {
    expect(costLineText({ credits: 6, remaining: 412 })).toBe("6 credits, 412 left");
    expect(costLineText({ credits: 1, remaining: 4 })).toBe("1 credit, 4 left");
    expect(costLineText({ credits: 4, remaining: 0 })).toBe("4 credits, 0 left");
  });

  it("renders as one line", () => {
    render(<CostLine credits={6} remaining={412} />);
    expect(screen.getByText("6 credits, 412 left")).toBeTruthy();
  });
});
