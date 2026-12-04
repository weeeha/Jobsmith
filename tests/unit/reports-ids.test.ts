import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import { REPORT_IDS, REPORT_TITLES, isReportId, reportHref, reportsHref } from "@/lib/reports/ids";
import { pickParam } from "@/lib/reports/params";

describe("report ids", () => {
  it("are the six from the spec, each with a title", () => {
    expect([...REPORT_IDS].sort()).toEqual(["added", "companies", "outcomes", "response", "stages", "time"]);
    for (const id of REPORT_IDS) expect(REPORT_TITLES[id].length).toBeGreaterThan(0);
  });
  it("isReportId refuses anything else", () => {
    expect(isReportId("stages")).toBe(true);
    expect(isReportId("nope")).toBe(false);
    expect(isReportId("")).toBe(false);
  });
  it("an address always carries the window, then the page's own controls", () => {
    expect(reportsHref("90d")).toBe("/reports?window=90d");
    expect(reportHref("stages", "all")).toBe("/reports/stages?window=all");
    expect(reportHref("stages", "search", { stage: "panel_final", view: "table" })).toBe(
      "/reports/stages?window=search&stage=panel_final&view=table",
    );
  });
  it("the dashboard and the detail page files exist", () => {
    const root = path.join(__dirname, "../..");
    expect(existsSync(path.join(root, "app/(app)/reports/page.tsx"))).toBe(true);
    expect(existsSync(path.join(root, "app/(app)/reports/[report]/page.tsx"))).toBe(true);
  });
});

describe("pickParam", () => {
  const allowed = ["saved", "applied"] as const;
  it("takes an allowed value", () => {
    expect(pickParam("applied", allowed, "saved")).toBe("applied");
  });
  it("falls back on a missing, unknown or empty value", () => {
    expect(pickParam(undefined, allowed, "saved")).toBe("saved");
    expect(pickParam("nope", allowed, "saved")).toBe("saved");
    expect(pickParam("", allowed, "applied")).toBe("applied");
  });
  it("reads the first value of a repeated key", () => {
    expect(pickParam(["x", "applied"], allowed, "saved")).toBe("saved");
    expect(pickParam(["applied", "x"], allowed, "saved")).toBe("applied");
    expect(pickParam([], allowed, "saved")).toBe("saved");
  });
});
