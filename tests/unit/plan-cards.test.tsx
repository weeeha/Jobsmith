// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PlanCards } from "@/components/billing/plan-cards";
import { BillingButtons } from "@/components/billing/billing-buttons";
import { PLANS } from "@/lib/billing/plans";

afterEach(cleanup);

const noop = async () => ({ ok: true as const, url: "https://pay.example/c" });

describe("PlanCards", () => {
  it("lists trial, free, standard and plus with the numbers from PLANS", () => {
    render(<PlanCards signedIn current={null} startCheckout={noop} />);
    for (const name of ["Trial", "Free", "Standard", "Plus"]) expect(screen.getByText(name)).toBeTruthy();
    expect(screen.getByText(`$${PLANS.standard.price} a month`)).toBeTruthy();
    expect(screen.getByText("600 credits a month")).toBeTruthy();
    expect(screen.getByText("1,800 credits a month")).toBeTruthy();
    expect(screen.getByText("2 GB of storage")).toBeTruthy();
  });

  it("holds no number of its own: changing PLANS changes the page", () => {
    const before = PLANS.standard.credits;
    (PLANS.standard as { credits: number }).credits = 777;
    try {
      render(<PlanCards signedIn current={null} startCheckout={noop} />);
      expect(screen.getByText("777 credits a month")).toBeTruthy();
    } finally {
      (PLANS.standard as { credits: number }).credits = before;
    }
  });

  it("links to sign up when signed out and starts checkout when signed in", async () => {
    const { unmount } = render(<PlanCards signedIn={false} current={null} startCheckout={noop} />);
    const links = screen.getAllByRole("link", { name: /Choose/ });
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/signup", "/signup"]);
    unmount();
    const start = vi.fn(async () => ({ ok: false as const, message: "Checkout is unavailable right now. Try again in a minute." }));
    render(<PlanCards signedIn current="trial" startCheckout={start} />);
    fireEvent.click(screen.getByRole("button", { name: "Choose Standard" }));
    expect(start).toHaveBeenCalledWith("standard");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Checkout is unavailable"));
  });

  it("loads no Stripe script", () => {
    const { container } = render(<PlanCards signedIn current={null} startCheckout={noop} />);
    expect(container.innerHTML).not.toContain("js.stripe.com");
  });
});

describe("BillingButtons", () => {
  it("Upgrade calls startCheckout once and Manage billing calls openPortal once", async () => {
    const startCheckout = vi.fn(async () => ({ ok: false as const, message: "no" }));
    const openPortal = vi.fn(async () => ({ ok: false as const, message: "no" }));
    const { unmount } = render(<BillingButtons paid={false} startCheckout={startCheckout} openPortal={openPortal} />);
    fireEvent.click(screen.getByRole("button", { name: "Upgrade" }));
    await waitFor(() => expect(startCheckout).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("Manage billing")).toBeNull();
    unmount();
    render(<BillingButtons paid startCheckout={startCheckout} openPortal={openPortal} />);
    fireEvent.click(screen.getByRole("button", { name: "Manage billing" }));
    await waitFor(() => expect(openPortal).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("Upgrade")).toBeNull();
  });
});
