// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { FunnelTiles } from "@/components/funnel/tiles";
import { conversionText } from "@/lib/funnel/format";
import { responseFinding } from "@/lib/reports/findings";
import { makeConversion } from "@/lib/funnel/types";

describe("FunnelTiles", () => {
  it("shows the four labels and the values", () => {
    const { container } = render(
      <FunnelTiles window="all" tiles={{ jobs: 12, applied: 10, interviews: 6, offers: 1, responseRate: makeConversion(7, 9) }} />,
    );
    const labels = [...container.querySelectorAll("dt")].map((n) => n.textContent);
    const values = [...container.querySelectorAll("dd")].map((n) => n.textContent);
    expect(labels).toEqual(["Jobs", "Applied", "Interviews", "Offers"]);
    expect(values).toEqual(["12", "10", "6", "1"]);
  });

  it("each tile opens the stage report on the jobs behind its number, and keeps the window", () => {
    const { container } = render(
      <FunnelTiles window="90d" tiles={{ jobs: 12, applied: 10, interviews: 6, offers: 1, responseRate: makeConversion(7, 9) }} />,
    );
    const links = [...container.querySelectorAll('[data-slot="funnel-tile"] a')];
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/reports/stages?window=90d&stage=saved",
      "/reports/stages?window=90d",
      "/reports/stages?window=90d&stage=recruiter_screen",
      "/reports/stages?window=90d&stage=offer",
    ]);
    expect(links[1].getAttribute("aria-label")).toBe("Applied: 10. See the jobs.");
  });

  it("a percentage always shows its count beside it", () => {
    expect(conversionText(makeConversion(10, 12))).toBe("83% (10 of 12)");
    expect(conversionText(makeConversion(7, 9))).toBe("7 of 9");
  });

  it("the response rate moved to the Who replied card, which always shows the count", () => {
    const rate = makeConversion(10, 12);
    const { container } = render(
      <FunnelTiles window="all" tiles={{ jobs: 12, applied: 10, interviews: 6, offers: 1, responseRate: rate }} />,
    );
    expect(container.textContent).not.toContain("83%");
    const response = { responded: 10, noResponse: 2, waiting: 0, rate, medianDays: null, medianText: "Too few to tell", medianCount: 0 };
    expect(responseFinding({ response } as Parameters<typeof responseFinding>[0])).toEqual({ figure: "10 of 12", text: "applications got a reply" });
  });
});
