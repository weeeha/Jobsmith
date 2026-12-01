// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { CarryPanel } from "@/components/compare/carry-panel";
import type { CarryActionResult } from "@/components/compare/carry-types";
import { buildCarryModel } from "@/lib/compare/carry-model";

const push = vi.fn();
const refresh = vi.fn();
const toastSuccess = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock("sonner", () => ({ toast: { success: (m: string) => toastSuccess(m), error: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// Five separated edit regions; the last one collides with the new text.
function threeWay() {
  const rows = ["one", "two", "three", "four", "five"];
  const join = (list: string[]) => list.join("\n\nsep\n\n");
  const base = join(rows);
  const mine = join(rows.map((r) => `${r} mine`));
  const theirs = join(rows.map((r, i) => (i === 4 ? `${r} theirs` : r)));
  return buildCarryModel({ version: 3, bodyMd: mine, sourceBodyMd: base }, { bodyMd: theirs });
}

function twoWay() {
  return buildCarryModel(
    { version: 3, bodyMd: "a\nb\nc\nd\ne", sourceBodyMd: null },
    { bodyMd: "A\nb\nC\nd\ne" },
  );
}

type Submit = (input: Parameters<React.ComponentProps<typeof CarryPanel>["submit"]>[0]) => Promise<CarryActionResult>;

function renderPanel(model = threeWay(), submit: Submit = vi.fn(async () => ({ ok: true, status: "edited", version: 4, href: "/jobs/x?tab=documents&doc=job:cv" }) as CarryActionResult)) {
  render(
    <LiveAnnouncerProvider>
      <CarryPanel model={model} fromVersion={3} ontoVersion={4} fromHash="ha" ontoHash="hb" submit={submit} />
    </LiveAnnouncerProvider>,
  );
  return submit;
}

async function clickSave() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save to version 4" }));
    await Promise.resolve();
  });
}

describe("CarryPanel", () => {
  it("the summary line reads '4 of your edits apply cleanly. 1 needs a choice.' for the fixture", () => {
    renderPanel();
    expect(screen.getByText("4 of your edits apply cleanly. 1 needs a choice.")).toBeTruthy();
  });

  it("each conflict card shows original, edit and new text, with three radios and a seeded text area for 'Write it myself'", () => {
    renderPanel();
    const card = document.querySelector("[data-conflict-id]") as HTMLElement;
    expect(within(card).getByText("The original")).toBeTruthy();
    expect(within(card).getByText("Your edit")).toBeTruthy();
    expect(within(card).getByText("The new text")).toBeTruthy();
    expect(within(card).getAllByRole("radio").map((r) => r.parentElement?.textContent)).toEqual([
      "Keep my edit",
      "Take the new text",
      "Write it myself",
    ]);
    expect(within(card).queryByRole("textbox")).toBeNull();
    fireEvent.click(within(card).getByRole("radio", { name: "Write it myself" }));
    expect((within(card).getByRole("textbox") as HTMLTextAreaElement).value).toBe("five mine");
  });

  it("the preview follows the choices and marks an open conflict", () => {
    renderPanel();
    const preview = screen.getByTestId("carry-preview");
    expect(preview.textContent).toContain("Needs a choice");
    expect(preview.textContent).toContain("five mine");
    fireEvent.click(screen.getByRole("radio", { name: "Take the new text" }));
    expect(preview.textContent).not.toContain("Needs a choice");
    expect(preview.textContent).toContain("five theirs");
    expect(preview.textContent).not.toContain("five mine");
    fireEvent.click(screen.getByRole("radio", { name: "Keep my edit" }));
    expect(preview.textContent).toContain("five mine");
  });

  it("Save with an open conflict does not submit and focuses the first radio of the first open conflict", async () => {
    const submit = renderPanel();
    await clickSave();
    expect(submit).not.toHaveBeenCalled();
    const first = document.querySelector('[data-conflict-id] [role="radio"]');
    expect(document.activeElement).toBe(first);
    expect(screen.getByRole("alert").textContent).toBe("Pick a side for every change first.");
  });

  it("nothing is written until Save: changing choices never calls submit", () => {
    const submit = renderPanel();
    fireEvent.click(screen.getByRole("radio", { name: "Keep my edit" }));
    fireEvent.click(screen.getByRole("radio", { name: "Take the new text" }));
    expect(submit).not.toHaveBeenCalled();
  });

  it("in two-way mode every pair is a choice starting on the new text and the no-original note shows once", async () => {
    const submit = renderPanel(twoWay());
    expect(screen.getAllByText(/has no saved original/)).toHaveLength(1);
    const cards = document.querySelectorAll("[data-conflict-id]");
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      expect((within(card as HTMLElement).getByRole("radio", { name: "Take the new text" })).getAttribute("aria-checked")).toBe("true");
    }
    await clickSave();
    expect(submit).toHaveBeenCalledOnce();
  });

  it("a stale result says so and refreshes the page", async () => {
    const submit = vi.fn(async () => ({ ok: false, code: "stale", message: "x" }) as CarryActionResult);
    renderPanel(threeWay(), submit);
    fireEvent.click(screen.getByRole("radio", { name: "Keep my edit" }));
    await clickSave();
    expect(screen.getByRole("alert").textContent).toBe("Version 4 changed since you opened this. Here is a fresh merge.");
    expect(refresh).toHaveBeenCalledOnce();
    expect(push).not.toHaveBeenCalled();
  });

  it.each([
    ["versioned", 5, "Version 4 was sent, so your edits were saved as version 5."],
    ["edited", 4, "Saved your edits to version 4."],
  ] as const)("a %s success toasts and navigates to the returned href", async (status, version, text) => {
    const submit = vi.fn(async () => ({ ok: true, status, version, href: "/jobs/x?tab=documents&doc=job:cv" }) as CarryActionResult);
    renderPanel(threeWay(), submit);
    fireEvent.click(screen.getByRole("radio", { name: "Keep my edit" }));
    await clickSave();
    expect(submit).toHaveBeenCalledWith({
      fromVersion: 3,
      ontoVersion: 4,
      fromHash: "ha",
      ontoHash: "hb",
      choices: { 1: "mine" },
    });
    expect(toastSuccess).toHaveBeenCalledWith(text);
    expect(push).toHaveBeenCalledWith("/jobs/x?tab=documents&doc=job:cv");
  });

  it("renders a document containing HTML as text", () => {
    const model = buildCarryModel(
      { version: 3, bodyMd: "<img src=x onerror=alert(1)>\nmine", sourceBodyMd: "<img src=x onerror=alert(1)>\nbase" },
      { bodyMd: "<img src=x onerror=alert(1)>\ntheirs" },
    );
    renderPanel(model);
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByTestId("carry-preview").textContent).toContain("<img src=x onerror=alert(1)>");
  });
});
