// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

import { saveMeSectionAction } from "@/app/(app)/me/actions";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { SkillsTab } from "@/components/me/skills-editor";
import { EMPTY_ME, type MeDoc } from "@/lib/me/doc";

vi.mock("@/app/(app)/me/actions", () => ({ saveMeSectionAction: vi.fn(), proposeMeAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const save = vi.mocked(saveMeSectionAction);

const twoGroups: MeDoc = {
  ...EMPTY_ME,
  skills: [
    { id: "g1", name: "Craft", skills: ["Figma", "Prototyping"] },
    { id: "g2", name: "Tools", skills: ["Miro"] },
  ],
};

function wrap(node: React.ReactNode) {
  render(<LiveAnnouncerProvider>{node}</LiveAnnouncerProvider>);
}

/** A save that stays in flight until the test lets it go. */
function pendingSave() {
  let release: () => void = () => {};
  save.mockImplementation(
    () =>
      new Promise((resolve) => {
        release = () => resolve({ ok: true, data: twoGroups });
      }),
  );
  return () => release();
}

beforeEach(() => {
  save.mockReset();
});

describe("the skills tab while a group editor is open", () => {
  it("hides every add input and disables every chip remove", () => {
    wrap(<SkillsTab me={twoGroups} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Craft" }));
    expect(screen.queryByRole("textbox", { name: "Add a skill to Tools" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Add a skill to Craft" })).toBeNull();
    expect((screen.getByRole("button", { name: "Remove Miro from Tools" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("hides the add inputs while the whole-section editor is open", () => {
    wrap(<SkillsTab me={twoGroups} />);
    fireEvent.click(screen.getByRole("button", { name: "Add group" }));
    expect(screen.queryByRole("textbox", { name: "Add a skill to Tools" })).toBeNull();
  });
});

describe("one save at a time on the skills tab", () => {
  it("an add in flight disables chip removes and the other add buttons", async () => {
    const release = pendingSave();
    wrap(<SkillsTab me={twoGroups} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Add a skill to Craft" }), { target: { value: "Accessibility" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add skill to Craft" }));
    });
    expect((screen.getByRole("button", { name: "Remove Miro from Tools" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Add skill to Tools" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => release());
    expect((screen.getByRole("button", { name: "Remove Miro from Tools" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("a remove in flight disables the add buttons", async () => {
    const release = pendingSave();
    wrap(<SkillsTab me={twoGroups} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Remove Miro from Tools" }));
    });
    expect((screen.getByRole("button", { name: "Add skill to Craft" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => release());
    expect((screen.getByRole("button", { name: "Add skill to Craft" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("adding skills", () => {
  it("splits on commas, as the group editor does, and skips duplicates", async () => {
    save.mockResolvedValue({ ok: true, data: twoGroups });
    wrap(<SkillsTab me={twoGroups} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Add a skill to Craft" }), { target: { value: "React, Vue, figma, react" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add skill to Craft" }));
    });
    expect(save).toHaveBeenCalledWith("skills", {
      skills: [
        { id: "g1", name: "Craft", skills: ["Figma", "Prototyping", "React", "Vue"] },
        { id: "g2", name: "Tools", skills: ["Miro"] },
      ],
    });
  });

  it("says the skill is already there and saves nothing when every one is a duplicate", async () => {
    wrap(<SkillsTab me={twoGroups} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Add a skill to Craft" }), { target: { value: "figma" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add skill to Craft" }));
    });
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByText("Already in Craft.")).toBeTruthy();
  });

  it("keeps focus in the add input while the save runs", async () => {
    const release = pendingSave();
    wrap(<SkillsTab me={twoGroups} />);
    const input = screen.getByRole("textbox", { name: "Add a skill to Craft" }) as HTMLInputElement;
    input.focus();
    fireEvent.change(input, { target: { value: "Accessibility" } });
    await act(async () => {
      fireEvent.submit(input.form!);
    });
    expect(input.disabled).toBe(false);
    expect(input.readOnly).toBe(true);
    expect(input.getAttribute("aria-busy")).toBe("true");
    expect(document.activeElement).toBe(input);
    await act(async () => release());
  });
});

describe("removing a chip", () => {
  it("moves focus to the group's add input, not the page", async () => {
    save.mockResolvedValue({ ok: true, data: twoGroups });
    wrap(<SkillsTab me={twoGroups} />);
    const remove = screen.getByRole("button", { name: "Remove Miro from Tools" });
    remove.focus();
    await act(async () => {
      fireEvent.click(remove);
    });
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Add a skill to Tools" }));
  });
});
