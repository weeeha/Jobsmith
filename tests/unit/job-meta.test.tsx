// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";

import { JobMeta, jobMetaChips } from "@/components/job/job-meta";
import { formatPayRange } from "@/lib/pipeline/pay";

const FULL = {
  location: "Berlin, Germany",
  workMode: "hybrid" as const,
  compMin: 165000,
  compMax: 200000,
  compCurrency: "USD",
  stageLabel: "Interviewing",
};

describe("formatPayRange", () => {
  it("joins a range, shows one known end, and is null with neither", () => {
    expect(formatPayRange(165000, 200000, "USD")).toBe(`${(165000).toLocaleString()}–${(200000).toLocaleString()} USD`);
    expect(formatPayRange(null, 90000, "EUR")).toBe(`${(90000).toLocaleString()} EUR`);
    expect(formatPayRange(90000, null, null)).toBe((90000).toLocaleString());
    expect(formatPayRange(null, null, "USD")).toBeNull();
  });
});

describe("jobMetaChips", () => {
  it("lists place, work mode, pay and stage in that order", () => {
    expect(jobMetaChips(FULL).map((chip) => chip.key)).toEqual(["location", "work-mode", "pay", "stage"]);
    expect(jobMetaChips(FULL)[1].label).toBe("Hybrid");
  });

  it("leaves out what is not known, blank text included", () => {
    expect(
      jobMetaChips({ location: "  ", workMode: null, compMin: null, compMax: null, compCurrency: "USD", stageLabel: "Saved" }).map(
        (chip) => chip.key,
      ),
    ).toEqual(["stage"]);
  });

  it("does not repeat a work mode that is already the place", () => {
    expect(jobMetaChips({ ...FULL, location: "Remote", workMode: "remote" }).map((chip) => chip.label)).toEqual([
      "Remote",
      formatPayRange(165000, 200000, "USD"),
      "Interviewing",
    ]);
  });

  it("marks only the stage as the accent chip", () => {
    expect(jobMetaChips(FULL).filter((chip) => chip.accent).map((chip) => chip.key)).toEqual(["stage"]);
  });
});

describe("JobMeta", () => {
  it("renders a labelled list of chips, each with a decorative icon", () => {
    render(<JobMeta {...FULL} />);
    const list = screen.getByRole("list", { name: "Job facts" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "Berlin, Germany",
      "Hybrid",
      formatPayRange(165000, 200000, "USD"),
      "Interviewing",
    ]);
    for (const item of items) {
      expect(item.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    }
    // The stage takes the accent colour the account menu picks; the rest stay muted.
    expect(list.querySelector('[data-chip="stage"]')!.className).toContain("text-text-accent");
    expect(list.querySelector('[data-chip="location"]')!.className).toContain("text-muted-foreground");
  });

  it("renders nothing when no fact is known", () => {
    const { container } = render(<JobMeta location={null} workMode={null} compMin={null} compMax={null} compCurrency={null} />);
    expect(container.innerHTML).toBe("");
  });
});
