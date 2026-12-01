// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { PlanSection, type PlanSectionProps } from "@/components/settings/plan-section";
import { UsageSection } from "@/components/settings/usage-section";

afterEach(cleanup);

const props: PlanSectionProps = {
  plan: "standard",
  balance: { allowance: 412, bonus: 25, periodAllowance: 600, periodEnd: new Date("2026-11-14T12:00:00Z"), plan: "standard", suspended: false },
  trialEndsAt: null,
  quotas: [
    { task: "tailored_cv", label: "Tailored CV", used: 3, cap: 15, unit: "runs" },
    { task: "tts", label: "Voice audio", used: 4000, cap: 120_000, unit: "characters" },
  ],
  storage: { used: 50 * 1024 * 1024, limit: 2048 * 1024 * 1024 },
  billing: false,
};

describe("PlanSection", () => {
  it("shows the balance, the bonus line, a quota piece per task and the storage quota", () => {
    render(<PlanSection {...props} />);
    expect(screen.getByText("412 of 600 left")).toBeTruthy();
    expect(screen.getByText(/Plus 25 bonus credits/)).toBeTruthy();
    expect(screen.getAllByRole("progressbar").length).toBeGreaterThanOrEqual(4);
    expect(screen.getByText("3 of 15 runs")).toBeTruthy();
    expect(screen.getByText("4,000 of 120,000 characters")).toBeTruthy();
    expect(screen.getByText(/50 MB used of 2.0 GB/)).toBeTruthy();
    expect(screen.getByText(/Credits renew on/)).toBeTruthy();
  });

  it("has no Upgrade or Manage billing button while billing is off", () => {
    render(<PlanSection {...props} />);
    expect(screen.queryByText("Upgrade")).toBeNull();
    expect(screen.queryByText("Manage billing")).toBeNull();
  });

  it("offers Upgrade on a trial and Manage billing on a paid plan when billing is on", () => {
    const { unmount } = render(<PlanSection {...props} plan="trial" trialEndsAt={new Date("2026-11-14T00:00:00Z")} billing />);
    expect(screen.getByRole("link", { name: "Upgrade" }).getAttribute("href")).toBe("/pricing");
    expect(screen.getByText(/Your trial ends on/)).toBeTruthy();
    unmount();
    render(<PlanSection {...props} billing />);
    expect(screen.getByRole("link", { name: "Manage billing" }).getAttribute("href")).toBe("/settings/plan");
  });

  it("marks a full quota", () => {
    render(<PlanSection {...props} quotas={[{ task: "tailored_cv", label: "Tailored CV", used: 15, cap: 15, unit: "runs" }]} />);
    expect(screen.getByText("15 of 15 runs").className).toContain("text-destructive");
  });
});

describe("UsageSection", () => {
  it("lists the lines, or says nothing yet", () => {
    const { unmount } = render(<UsageSection lines={[{ at: new Date("2026-11-05T10:00:00Z"), text: "Fit score, 1 credit", credits: 1 }]} />);
    expect(screen.getByText("Fit score, 1 credit")).toBeTruthy();
    unmount();
    render(<UsageSection lines={[]} />);
    expect(screen.getByText("Nothing yet.")).toBeTruthy();
  });
});
