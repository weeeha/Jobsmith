// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { CarryBanner } from "@/components/compare/carry-banner";
import { carryBannerFor } from "@/lib/compare/carry-banner";
import { canCarry } from "@/lib/compare/carry-model";

afterEach(cleanup);

const edited = new Date("2026-03-02T00:00:00Z");
const versions = (origins: ("pushed" | "pasted" | "generated" | "edited")[], editedAt: (Date | null)[]) =>
  origins.map((origin, i) => ({ version: i + 1, origin, editedAt: editedAt[i] ?? null })) as Parameters<typeof carryBannerFor>[0];

describe("CarryBanner", () => {
  it("reads 'Version 4 was pushed after you edited version 3.' with a link to the compare page anchor", () => {
    render(<CarryBanner latestVersion={4} baseVersion={3} origin="pushed" href="/jobs/x/compare?a=3&b=4#carry" />);
    expect(screen.getByText("Version 4 was pushed after you edited version 3.")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Carry your edits into version 4." });
    expect(link.getAttribute("href")).toBe("/jobs/x/compare?a=3&b=4#carry");
  });

  it("for a generated latest version the first sentence reads 'generated'", () => {
    render(<CarryBanner latestVersion={4} baseVersion={3} origin="generated" href="/x#carry" />);
    expect(screen.getByText("Version 4 was generated after you edited version 3.")).toBeTruthy();
  });
});

describe("carryBannerFor", () => {
  it("shows above the latest version only, when the version before it was edited", () => {
    const v = versions(["pushed", "pushed"], [edited, null]);
    expect(carryBannerFor(v, 2)).toEqual({ latestVersion: 2, baseVersion: 1, origin: "pushed" });
    const older = versions(["pushed", "pushed", "pushed"], [edited, null, null]);
    expect(carryBannerFor(older, 2)).toBeNull();
  });

  it("is null when the previous version has no edit", () => {
    expect(carryBannerFor(versions(["pushed", "pushed"], [null, null]), 2)).toBeNull();
  });

  it("names a generated latest version", () => {
    expect(carryBannerFor(versions(["pushed", "generated"], [edited, null]), 2)?.origin).toBe("generated");
  });

  it("a pasted latest version gets no banner but the compare page still offers the carry", () => {
    const v = versions(["pushed", "pasted"], [edited, null]);
    expect(carryBannerFor(v, 2)).toBeNull();
    expect(canCarry(v, 1, 2)).toBe(true);
  });
});

describe("when the compare page offers the panel", () => {
  it("needs an edit on a, a newer and latest b, and b from outside the editor", () => {
    expect(canCarry(versions(["pushed", "pushed"], [edited, null]), 1, 2)).toBe(true);
    expect(canCarry(versions(["pushed", "pushed"], [null, null]), 1, 2)).toBe(false);
    expect(canCarry(versions(["pushed", "pushed", "pushed"], [edited, null, null]), 1, 2)).toBe(false);
    expect(canCarry(versions(["pushed", "edited"], [edited, edited]), 1, 2)).toBe(false);
    expect(canCarry(versions(["pushed", "generated"], [edited, null]), 1, 2)).toBe(true);
    expect(canCarry(versions(["pushed", "pushed"], [edited, null]), 2, 1)).toBe(false);
  });
});
