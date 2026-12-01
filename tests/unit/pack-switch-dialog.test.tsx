// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { choosePackAction } from "@/app/(app)/settings/actions";
import { PackSection, type PackSectionProps } from "@/components/settings/pack-section";
import type { PackNotice } from "@/lib/packs/active";

vi.mock("@/app/(app)/settings/actions", () => ({ choosePackAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const mocked = vi.mocked(choosePackAction);

const PACKS: PackSectionProps["packs"] = [
  {
    id: "product-design",
    name: "Product design",
    description: "Design roles.",
    stages: [{ label: "Saved" }, { label: "Applied" }, { label: "Portfolio review" }],
    outsideSeniority: [],
  },
  {
    id: "fixture-pack",
    name: "Fixture pack",
    description: "A fixture.",
    stages: [{ label: "Saved" }, { label: "Applied" }, { label: "Craft review" }],
    outsideSeniority: ["Junior", "Lead"],
  },
  {
    id: "plain",
    name: "Plain pack",
    description: "Another.",
    stages: [{ label: "Saved" }],
    outsideSeniority: [],
  },
];

function renderSection(notices: PackNotice[] = [], activeId = "product-design") {
  render(
    <LiveAnnouncerProvider>
      <PackSection packs={PACKS} activeId={activeId} notices={notices} />
    </LiveAnnouncerProvider>,
  );
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function open(name: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole("radio", { name: new RegExp(name) }));
  });
  await flush();
  return screen.getByRole("dialog");
}

beforeEach(() => {
  mocked.mockReset();
  mocked.mockResolvedValue({ ok: true, data: { packId: "fixture-pack", packVersion: 1 } });
});

describe("PackSection", () => {
  it("lists each pack's name and description under 'Role pack' and marks the active one", () => {
    renderSection();
    expect(screen.getByRole("heading", { name: "Role pack" })).toBeTruthy();
    expect(screen.getByText("A fixture.")).toBeTruthy();
    const radios = screen.getAllByRole("radio");
    expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual(["true", "false", "false"]);
  });

  it("shows the new template as a list of visible stage labels in kind order", async () => {
    renderSection();
    const dialog = await open("Fixture pack");
    const items = within(within(dialog).getByRole("list")).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual(["Saved", "Applied", "Craft review"]);
  });

  it("shows the two fixed lines", async () => {
    renderSection();
    const dialog = await open("Plain pack");
    expect(within(dialog).getByText("Board columns are renamed now")).toBeTruthy();
    expect(within(dialog).getByText("Jobs you already have keep their stages, scores and documents")).toBeTruthy();
  });

  it("shows a seniority line when stored values fall outside the new list", async () => {
    renderSection();
    const dialog = await open("Fixture pack");
    expect(
      within(dialog).getByText(
        "Your saved seniority choices Junior and Lead are not in this pack's list. They stay checked until you remove them.",
      ),
    ).toBeTruthy();
  });

  it("omits the seniority line when none fall outside", async () => {
    renderSection();
    const dialog = await open("Plain pack");
    expect(within(dialog).queryByText(/Your saved seniority choices/)).toBeNull();
  });

  it("Cancel closes without calling the action; Switch calls it once with the pack id", async () => {
    renderSection();
    let dialog = await open("Fixture pack");
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    });
    await flush();
    expect(mocked).not.toHaveBeenCalled();
    dialog = await open("Fixture pack");
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Switch" }));
    });
    await flush();
    expect(mocked).toHaveBeenCalledTimes(1);
    expect(mocked).toHaveBeenCalledWith("fixture-pack");
  });

  it("announces 'Role pack changed to <name>.' after a switch", async () => {
    renderSection();
    const dialog = await open("Fixture pack");
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Switch" }));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 120));
    });
    expect(screen.getAllByRole("status").some((el) => el.textContent === "Role pack changed to Fixture pack.")).toBe(true);
  });

  it("the updated notice shows its message and template, and Dismiss stamps the version", async () => {
    renderSection(
      [{ kind: "updated", packId: "product-design", version: 2, message: "The Product design pack was updated to version 2." }],
    );
    expect(screen.getByText("The Product design pack was updated to version 2.")).toBeTruthy();
    expect(screen.getAllByRole("list").some((list) => list.textContent?.includes("Portfolio review"))).toBe(true);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    });
    await flush();
    expect(mocked).toHaveBeenCalledWith("product-design");
  });

  it("the missing notice shows its message and no Dismiss", () => {
    const message = "The role pack 'sales' is not installed here. Using Product design until it is.";
    renderSection([{ kind: "missing", packId: "sales", message }]);
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
  });
});
