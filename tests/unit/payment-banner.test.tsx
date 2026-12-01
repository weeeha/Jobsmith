// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PaymentBanner } from "@/components/billing/payment-banner";

afterEach(cleanup);

describe("PaymentBanner", () => {
  it("shows the exact sentence and an Update card button that opens the portal once", async () => {
    const openPortal = vi.fn(async () => ({ ok: false as const, message: "The portal is unavailable." }));
    render(<PaymentBanner graceEndsAt={new Date("2026-12-17T10:00:00Z")} openPortal={openPortal} />);
    expect(screen.getByRole("status").textContent).toMatch(/^Your last payment did not go through\. Update your card by .+ to keep your plan\./);
    fireEvent.click(screen.getByRole("button", { name: "Update card" }));
    await waitFor(() => expect(openPortal).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("The portal is unavailable."));
  });
});
