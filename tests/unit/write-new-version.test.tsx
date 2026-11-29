// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { RefreshDialogTrigger } from "@/components/research/refresh-dialog";
import { WriteNewVersion } from "@/components/research/write-new-version";
import { writeNewVersionAction } from "@/app/(app)/research-actions";
import { writeNewVersionOffered } from "@/lib/research/kinds";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/(app)/research-actions", () => ({
  requestRefreshAction: vi.fn(),
  cancelRefreshAction: vi.fn(),
  refreshPromptAction: vi.fn(),
  writeNewVersionAction: vi.fn(),
}));
vi.mock("@/components/job/paste-dialog", () => ({
  PasteDialogTrigger: (p: { label: string }) => <button type="button">{p.label}</button>,
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const target = { slug: "designer-at-northwind", scope: "opportunity" } as const;
const base = {
  target,
  opportunityId: "opp-1",
  docKey: "fit-brief",
  title: "Fit brief",
  kind: "fit_brief" as const,
  stageId: null,
  version: 2,
  latest: true,
  stageOptions: [],
  open: null,
  aiFitBrief: true,
  fitBriefCost: { credits: 4, balance: 412 },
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

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("writeNewVersionOffered", () => {
  it("is true only for the fit_brief kind under key 'fit-brief', on the latest version, with AI on", () => {
    const ok = { kind: "fit_brief", key: "fit-brief", latest: true, aiOn: true };
    expect(writeNewVersionOffered(ok)).toBe(true);
    expect(writeNewVersionOffered({ ...ok, kind: "research" })).toBe(false);
    expect(writeNewVersionOffered({ ...ok, kind: "people_notes" })).toBe(false);
    expect(writeNewVersionOffered({ ...ok, key: "fit-brief-2" })).toBe(false);
    expect(writeNewVersionOffered({ ...ok, latest: false })).toBe(false);
    expect(writeNewVersionOffered({ ...ok, aiOn: false })).toBe(false);
  });
});

describe("refresh dialog, third way", () => {
  it("shows 'Write a new version' on a fit brief with AI on, next to the other two ways", async () => {
    renderTrigger();
    await openDialog();
    expect(screen.getByRole("button", { name: "Write a new version" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy refresh prompt" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Paste a new version" })).toBeTruthy();
  });

  it("with AI off the option is absent and the other two ways stay", async () => {
    renderTrigger({ aiFitBrief: false });
    await openDialog();
    expect(screen.queryByRole("button", { name: "Write a new version" })).toBeNull();
    expect(screen.getByRole("button", { name: "Copy refresh prompt" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Paste a new version" })).toBeTruthy();
  });

  it("is absent on research, on people notes and on a fit brief under another key", async () => {
    for (const over of [{ kind: "research" as const, docKey: "recon" }, { kind: "people_notes" as const, docKey: "people" }, { docKey: "fit-brief-old" }]) {
      renderTrigger(over);
      await openDialog();
      expect(screen.queryByRole("button", { name: "Write a new version" })).toBeNull();
      cleanup();
    }
  });

  it("shows Hosted's cost and balance line, '4 credits, 412 left'", async () => {
    renderTrigger();
    await openDialog();
    expect(screen.getByText("4 credits, 412 left")).toBeTruthy();
  });

  it("shows no cost line when credits are off", async () => {
    renderTrigger({ fitBriefCost: null });
    await openDialog();
    expect(screen.queryByText(/credits/)).toBeNull();
  });
});

describe("WriteNewVersion", () => {
  it("calls the action with the job slug only, no note, then refreshes and announces", async () => {
    vi.mocked(writeNewVersionAction).mockResolvedValue({ ok: true, data: { runId: "g1" } });
    const onStarted = vi.fn();
    render(
      <LiveAnnouncerProvider>
        <WriteNewVersion slug="designer-at-northwind" cost={{ credits: 4, balance: 412 }} onStarted={onStarted} />
      </LiveAnnouncerProvider>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Write a new version" }));
    });
    expect(writeNewVersionAction).toHaveBeenCalledWith("designer-at-northwind");
    expect(vi.mocked(writeNewVersionAction).mock.calls[0]).toHaveLength(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(onStarted).toHaveBeenCalledTimes(1);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 80));
    });
    expect(screen.getByRole("status").textContent).toBe("Writing your fit brief.");
  });

  it.each([
    ["no_resume", "Add your resume in Settings, then try again."],
    ["busy", "Two documents are already being written. Wait for one to finish, then try again."],
    ["no_credits", "You are out of credits. Upgrade or wait for your credits to renew, then try again."],
  ])("shows the refusal copy for %s and does not refresh", async (code, message) => {
    vi.mocked(writeNewVersionAction).mockResolvedValue({ ok: false, code: code as "busy", message });
    const onStarted = vi.fn();
    render(
      <LiveAnnouncerProvider>
        <WriteNewVersion slug="s" cost={null} onStarted={onStarted} />
      </LiveAnnouncerProvider>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Write a new version" }));
    });
    expect(screen.getByRole("alert").textContent).toBe(message);
    expect(refresh).not.toHaveBeenCalled();
    expect(onStarted).not.toHaveBeenCalled();
  });

  it("with too few credits, says so and does not call the action", async () => {
    render(
      <LiveAnnouncerProvider>
        <WriteNewVersion slug="s" cost={{ credits: 4, balance: 3 }} />
      </LiveAnnouncerProvider>,
    );
    const button = screen.getByRole("button", { name: "Write a new version" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByText(/out of credits/i)).toBeTruthy();
    expect(writeNewVersionAction).not.toHaveBeenCalled();
  });
});
