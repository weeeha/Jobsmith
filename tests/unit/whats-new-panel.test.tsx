// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { WhatsNewPanel } from "@/components/research/whats-new-panel";
import type { WhatsNewLine } from "@/lib/compare/whats-new";

const lines: WhatsNewLine[] = [
  { rule: "new_section", text: "New section: Funding." },
  { rule: "number", text: "Headcount: 1,200 to 1,450." },
];
const href = "/jobs/x/compare?doc=job%3Arecon&a=4&b=5";

describe("WhatsNewPanel", () => {
  it("the summary reads 'What changed in version 5'; open when asked, collapsed otherwise; 'See what changed' links to compare", () => {
    const { container, rerender } = render(<WhatsNewPanel version={5} lines={lines} open compareHref={href} />);
    const details = container.querySelector("details")!;
    expect(details.querySelector("summary")!.textContent).toBe("What changed in version 5");
    expect(details.open).toBe(true);
    expect(screen.getByRole("link", { name: "See what changed" }).getAttribute("href")).toBe(href);
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "New section: Funding.",
      "Headcount: 1,200 to 1,450.",
    ]);
    rerender(<WhatsNewPanel version={5} lines={lines} open={false} compareHref={href} />);
    expect(container.querySelector("details")!.open).toBe(false);
  });

  it("an empty list shows 'Nothing new that the app can list.' inside the panel", () => {
    const { container } = render(<WhatsNewPanel version={2} lines={[]} open compareHref={href} />);
    expect(container.querySelector("details")!.textContent).toContain("Nothing new that the app can list.");
    expect(screen.queryByRole("listitem")).toBeNull();
  });

  it("lines render as text nodes", () => {
    const evil: WhatsNewLine[] = [{ rule: "people", text: "Now mentions <img src=x onerror=alert(1)>." }];
    const { container } = render(<WhatsNewPanel version={2} lines={evil} open compareHref={href} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("li")!.textContent).toBe("Now mentions <img src=x onerror=alert(1)>.");
  });
});
