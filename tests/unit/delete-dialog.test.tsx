// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("@/app/(app)/settings/account-actions", () => ({}));

import { DeleteAccountDialog } from "@/components/settings/delete-account-dialog";

const counts = { jobs: 4, documents: 9, clips: 1 };

function renderDialog(overrides: Partial<React.ComponentProps<typeof DeleteAccountDialog>> = {}) {
  const start = vi.fn(async () => ({ ok: true as const, needsTyping: false }));
  const confirm = vi.fn(async () => ({ ok: false as const, code: "invalid", message: "Nope." }));
  render(<DeleteAccountDialog counts={counts} paid={false} onlyAccount={false} start={start} confirm={confirm} {...overrides} />);
  return { start, confirm };
}

async function open() {
  fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
  await screen.findByRole("dialog");
}

describe("DeleteAccountDialog", () => {
  it("step 1 shows counts, the export link and a password field", async () => {
    renderDialog();
    await open();
    expect(screen.getByText("4 jobs")).toBeTruthy();
    expect(screen.getByText("9 documents")).toBeTruthy();
    expect(screen.getByText("1 audio clip")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Download my data first" }).getAttribute("href")).toBe("/settings/export");
    expect(screen.getByLabelText("Current password")).toBeTruthy();
    expect(screen.queryByText(/subscription ends now/)).toBeNull();
  });

  it("names the subscription on a paid plan", async () => {
    renderDialog({ paid: true });
    await open();
    expect(screen.getByText("Your subscription ends now, with no refund for the rest of the period.")).toBeTruthy();
  });

  it("shows the wrong-password message and goes no further", async () => {
    const start = vi.fn(async () => ({ ok: false as const, code: "wrong_password", message: "That password is not right." }));
    renderDialog({ start });
    await open();
    fireEvent.change(screen.getByLabelText("Current password"), { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("That password is not right.")).toBeTruthy();
    expect(start).toHaveBeenCalledWith("nope");
    expect(screen.queryByText(/confirmation link/)).toBeNull();
    expect(screen.queryByLabelText(/Type delete my account/)).toBeNull();
  });

  it("with an email driver says a link was sent", async () => {
    renderDialog();
    await open();
    fireEvent.change(screen.getByLabelText("Current password"), { target: { value: "right password" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText(/We sent a confirmation link to your email/)).toBeTruthy();
  });

  it("without one asks for the exact phrase and keeps Delete account disabled until then", async () => {
    renderDialog({ start: vi.fn(async () => ({ ok: true as const, needsTyping: true })) });
    await open();
    fireEvent.change(screen.getByLabelText("Current password"), { target: { value: "right password" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    const field = await screen.findByLabelText("Type delete my account to confirm");
    const button = within(screen.getByRole("dialog")).getByRole("button", { name: "Delete account" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(field, { target: { value: "delete my accoun" } });
    expect(button.disabled).toBe(true);
    fireEvent.change(field, { target: { value: "delete my account" } });
    await waitFor(() => expect(button.disabled).toBe(false));
  });

  it("disables the button with a line on the only account of a self-hosted copy", () => {
    renderDialog({ onlyAccount: true });
    expect((screen.getByRole("button", { name: "Delete account" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("This is the only account on this instance.")).toBeTruthy();
  });

  it("opens at the last step from a mailed link", async () => {
    const { confirm } = renderDialog({ pendingToken: "tok" });
    await screen.findByRole("dialog");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete account" }));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith({ token: "tok" }));
  });
});
