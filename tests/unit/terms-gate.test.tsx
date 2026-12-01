// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const nav = vi.hoisted(() => ({ pathname: "/board" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

import { TermsGate } from "@/components/legal/terms-gate";

const noop = async () => {};

describe("TermsGate", () => {
  it("renders a blocking dialog with links, Accept focused and no close control", async () => {
    nav.pathname = "/board";
    render(<TermsGate pending onAccept={noop} onSignOut={noop} />);
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toBeTruthy();
    expect(screen.getByRole("link", { name: "terms" }).getAttribute("href")).toBe("/terms");
    expect(screen.getByRole("link", { name: "privacy page" }).getAttribute("href")).toBe("/privacy");
    const accept = screen.getByRole("button", { name: "Accept" });
    expect(accept).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(accept));
  });

  it("renders nothing when the terms are accepted", () => {
    nav.pathname = "/board";
    render(<TermsGate pending={false} onAccept={noop} onSignOut={noop} />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("stays out of the way on Settings, where export and delete live", () => {
    nav.pathname = "/settings";
    render(<TermsGate pending onAccept={noop} onSignOut={noop} />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
