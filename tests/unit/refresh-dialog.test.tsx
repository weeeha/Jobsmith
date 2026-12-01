// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { RefreshDialogTrigger } from "@/components/research/refresh-dialog";
import { cancelRefreshAction, refreshPromptAction, requestRefreshAction } from "@/app/(app)/research-actions";

// The live region announces "Refresh requested." too; these queries are about the
// notice on the page, so the announcer's status element is left out.
const NOT_LIVE_REGION = { ignore: '[role="status"], script, style' };

vi.mock("@/app/(app)/research-actions", () => ({
  requestRefreshAction: vi.fn(),
  cancelRefreshAction: vi.fn(),
  refreshPromptAction: vi.fn(),
}));
vi.mock("@/components/job/paste-dialog", () => ({
  PasteDialogTrigger: (p: { label: string; target: unknown }) => <button type="button" data-target={JSON.stringify(p.target)}>{p.label}</button>,
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const target = { slug: "designer-at-northwind", scope: "opportunity" } as const;
const base = {
  target,
  opportunityId: "opp-1",
  docKey: "recon",
  title: "Northwind research",
  kind: "research" as const,
  stageId: null,
  version: 4,
  latest: true,
  stageOptions: [{ id: "s1", label: "Recruiter screen" }],
  open: null,
  aiFitBrief: false,
};

function renderTrigger(over: Partial<React.ComponentProps<typeof RefreshDialogTrigger>> = {}) {
  return render(
    <LiveAnnouncerProvider>
      <RefreshDialogTrigger {...base} {...over} />
    </LiveAnnouncerProvider>,
  );
}

async function openDialog() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /^Refresh/ }));
  });
}

const writeText = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  writeText.mockResolvedValue(undefined);
});
afterEach(cleanup);

describe("RefreshDialogTrigger", () => {
  it("has a note field of at most 500 characters with a live count, 'Request a refresh', 'Copy refresh prompt' and 'Paste a new version'", async () => {
    renderTrigger();
    await openDialog();
    const note = screen.getByRole("textbox", { name: /note/i }) as HTMLTextAreaElement;
    expect(note.maxLength).toBe(500);
    expect(screen.getByText("0 / 500 characters")).toBeTruthy();
    fireEvent.change(note, { target: { value: "Check funding" } });
    expect(screen.getByText("13 / 500 characters")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Request a refresh" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy refresh prompt" })).toBeTruthy();
    const paste = screen.getByRole("button", { name: "Paste a new version" });
    expect(JSON.parse(paste.getAttribute("data-target")!)).toEqual({ mode: "version", scope: "opportunity", key: "recon" });
  });

  it("Request a refresh shows 'Refresh requested 2 Nov' with a Cancel button; Cancel removes it and announces 'Refresh request canceled.'", async () => {
    vi.mocked(requestRefreshAction).mockResolvedValue({ ok: true, data: { movedFrom: null, version: 4 } });
    vi.mocked(cancelRefreshAction).mockResolvedValue({ ok: true });
    renderTrigger();
    await openDialog();
    fireEvent.change(screen.getByRole("textbox", { name: /note/i }), { target: { value: "Funding" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Request a refresh" }));
    });
    expect(requestRefreshAction).toHaveBeenCalledWith(target, "recon", "Funding", 4);
    expect(screen.getByText(/Refresh requested/, NOT_LIVE_REGION).textContent).toMatch(/^Refresh requested .*\b\d{1,2}\b/);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Cancel/ }));
    });
    expect(cancelRefreshAction).toHaveBeenCalledWith(target, "recon");
    expect(screen.queryByText(/Refresh requested/, NOT_LIVE_REGION)).toBeNull();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 80));
    });
    expect(screen.getByRole("status").textContent).toBe("Refresh request canceled.");
  });

  it("shows an open request from the server with its date and Cancel", () => {
    renderTrigger({ open: { at: new Date("2026-11-02T12:00:00Z"), note: "x" } });
    expect(screen.getByText(/Refresh requested/, NOT_LIVE_REGION).textContent).toContain("Nov");
    expect(screen.getByRole("button", { name: /^Cancel/ })).toBeTruthy();
  });

  it("Copy refresh prompt calls the action, writes the text to the clipboard and announces 'Copied'; nothing else is sent", async () => {
    vi.mocked(refreshPromptAction).mockResolvedValue({ ok: true, data: { text: "PROMPT TEXT" } });
    renderTrigger();
    await openDialog();
    fireEvent.change(screen.getByRole("textbox", { name: /note/i }), { target: { value: "Funding" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy refresh prompt" }));
    });
    expect(refreshPromptAction).toHaveBeenCalledWith(target, "recon", "Funding");
    expect(writeText).toHaveBeenCalledWith("PROMPT TEXT");
    expect(requestRefreshAction).not.toHaveBeenCalled();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 80));
    });
    expect(screen.getByRole("status").textContent).toBe("Copied.");
  });

  it("a request made from an older viewed version says 'Applied to the latest version, 4.'", async () => {
    vi.mocked(requestRefreshAction).mockResolvedValue({ ok: true, data: { movedFrom: 3, version: 4 } });
    renderTrigger({ version: 3 });
    await openDialog();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Request a refresh" }));
    });
    expect(screen.getByText("Applied to the latest version, 4.")).toBeTruthy();
  });

  it("shows the server's message and keeps the dialog when the request fails", async () => {
    vi.mocked(requestRefreshAction).mockResolvedValue({ ok: false, code: "artifact_not_found", message: "This document no longer exists." });
    renderTrigger();
    await openDialog();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Request a refresh" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("This document no longer exists.");
    expect(screen.queryByText(/Refresh requested/, NOT_LIVE_REGION)).toBeNull();
  });

  it("the trigger is absent for a cv and for an older version", () => {
    const a = renderTrigger({ kind: "cv" });
    expect(a.container.textContent).toBe("");
    a.unmount();
    const b = renderTrigger({ latest: false });
    expect(b.container.textContent).toBe("");
  });
});
