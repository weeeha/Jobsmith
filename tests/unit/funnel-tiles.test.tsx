// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { FunnelTiles } from "@/components/funnel/tiles";
import { conversionText } from "@/lib/funnel/format";
import { makeConversion } from "@/lib/funnel/types";

describe("FunnelTiles", () => {
  it("shows the five labels and the values", () => {
    const { container } = render(
      <FunnelTiles tiles={{ jobs: 12, applied: 10, interviews: 6, offers: 1, responseRate: makeConversion(7, 9) }} />,
    );
    const labels = [...container.querySelectorAll("dt")].map((n) => n.textContent);
    const values = [...container.querySelectorAll("dd")].map((n) => n.textContent);
    expect(labels).toEqual(["Jobs", "Applied", "Interviews", "Offers", "Response rate"]);
    expect(values).toEqual(["12", "10", "6", "1", "7 of 9"]);
  });

  it("a percentage always shows its count beside it", () => {
    expect(conversionText(makeConversion(10, 12))).toBe("83% (10 of 12)");
    expect(conversionText(makeConversion(7, 9))).toBe("7 of 9");
    const { container } = render(
      <FunnelTiles tiles={{ jobs: 12, applied: 10, interviews: 6, offers: 1, responseRate: makeConversion(10, 12) }} />,
    );
    expect(container.textContent).toContain("83% (10 of 12)");
  });
});
