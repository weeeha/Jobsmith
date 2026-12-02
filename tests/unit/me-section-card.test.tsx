// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";

import { saveMeSectionAction } from "@/app/(app)/me/actions";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { AboutCard } from "@/components/me/about-editor";
import { HeaderEditor } from "@/components/me/header-editor";
import { ExperienceCard } from "@/components/me/experience-editor";
import { EMPTY_ME, type MeDoc } from "@/lib/me/doc";

vi.mock("@/app/(app)/me/actions", () => ({ saveMeSectionAction: vi.fn(), proposeMeAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const save = vi.mocked(saveMeSectionAction);

const lena: MeDoc = {
  ...EMPTY_ME,
  name: "Lena Hartmann",
  about: "I design booking flows for health apps.",
  experience: [
    {
      id: "r1",
      role: "Senior Product Designer",
      company: "Fernhill Health",
      start: "2022-03",
      end: null,
      points: ["Lead designer for the patient booking app."],
    },
  ],
};

function wrap(node: React.ReactNode) {
  render(<LiveAnnouncerProvider>{node}</LiveAnnouncerProvider>);
}

beforeEach(() => {
  save.mockReset();
  vi.mocked(toast.success).mockReset();
  vi.mocked(toast.error).mockReset();
});

describe("a section card", () => {
  it("shows its empty sentence and its one action when the section is empty", () => {
    wrap(<AboutCard me={EMPTY_ME} />);
    expect(screen.getByText("A few lines on what you do and what you want next.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Write About" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit About" })).toBeNull();
  });

  it("shows its view with an Edit button when the section has content", () => {
    wrap(<AboutCard me={lena} />);
    expect(screen.getByText("I design booking flows for health apps.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit About" })).toBeTruthy();
    expect(screen.queryByText("A few lines on what you do and what you want next.")).toBeNull();
  });

  it("opens its form after Edit, filled with what is saved", () => {
    wrap(<AboutCard me={lena} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit About" }));
    expect((screen.getByRole("textbox", { name: "About" }) as HTMLTextAreaElement).value).toBe("I design booking flows for health apps.");
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
  });

  it("restores the view on Cancel and sends nothing", () => {
    wrap(<AboutCard me={lena} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit About" }));
    fireEvent.change(screen.getByRole("textbox", { name: "About" }), { target: { value: "Changed text" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("I design booking flows for health apps.")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  it("saves the section, announces it and returns to the view", async () => {
    save.mockResolvedValue({ ok: true, data: { ...lena, about: "Changed text" } });
    wrap(<AboutCard me={lena} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit About" }));
    fireEvent.change(screen.getByRole("textbox", { name: "About" }), { target: { value: "Changed text" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(save).toHaveBeenCalledWith("about", { about: "Changed text" });
    expect(toast.success).toHaveBeenCalledWith("About saved");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByRole("button", { name: "Edit About" })).toBeTruthy();
  });

  it("keeps the form open with what was typed when a save fails, and toasts", async () => {
    save.mockResolvedValue({ ok: false, code: "invalid", message: "Keep About under 2000 characters.", fields: { about: "Keep About under 2000 characters." } });
    wrap(<AboutCard me={lena} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit About" }));
    fireEvent.change(screen.getByRole("textbox", { name: "About" }), { target: { value: "Too long" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect((screen.getByRole("textbox", { name: "About" }) as HTMLTextAreaElement).value).toBe("Too long");
    expect(screen.getAllByText("Keep About under 2000 characters.").length).toBeGreaterThan(0);
    expect(toast.error).toHaveBeenCalledWith("Keep About under 2000 characters.");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("keeps the form open and toasts when the request itself fails", async () => {
    save.mockRejectedValue(new Error("network"));
    wrap(<AboutCard me={lena} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit About" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(screen.getByRole("textbox", { name: "About" })).toBeTruthy();
    expect(toast.error).toHaveBeenCalledWith("Could not save. Try again.");
  });
});

describe("the experience card", () => {
  it("shows its empty sentence and Add role when there are no roles", () => {
    wrap(<ExperienceCard me={EMPTY_ME} />);
    expect(screen.getByText("Each role with its company, dates and a few lines on what you did.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add role" })).toBeTruthy();
  });

  it("shows each role with its dates and company", () => {
    wrap(<ExperienceCard me={lena} />);
    expect(screen.getByText("Senior Product Designer")).toBeTruthy();
    expect(screen.getByText("Mar 2022 to now")).toBeTruthy();
    expect(screen.getByText("Fernhill Health")).toBeTruthy();
  });

  it("shows a server message next to the field it names", async () => {
    save.mockResolvedValue({
      ok: false,
      code: "invalid",
      message: "The end comes before the start.",
      fields: { "experience.0.end": "The end comes before the start." },
    });
    wrap(<ExperienceCard me={lena} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Experience" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    const end = screen.getByLabelText("End", { exact: false });
    expect(end.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getAllByText("The end comes before the start.").length).toBeGreaterThan(0);
    expect(screen.getByRole("textbox", { name: "Role" })).toBeTruthy();
  });

  it("sends a role with no end as an open role", async () => {
    save.mockResolvedValue({ ok: true, data: lena });
    wrap(<ExperienceCard me={lena} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Experience" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(save).toHaveBeenCalledWith("experience", {
      experience: [
        {
          id: "r1",
          role: "Senior Product Designer",
          company: "Fernhill Health",
          start: "2022-03",
          end: null,
          points: ["Lead designer for the patient booking app."],
        },
      ],
    });
  });
});

describe("the header editor", () => {
  it("starts the name empty and shows the account name only as a placeholder", async () => {
    save.mockResolvedValue({ ok: true, data: EMPTY_ME });
    wrap(<HeaderEditor me={EMPTY_ME} placeholder="lena@fernhill.test" headline="" onClose={vi.fn()} />);
    const name = screen.getByRole("textbox", { name: "Name" }) as HTMLInputElement;
    expect(name.value).toBe("");
    expect(name.placeholder).toBe("lena@fernhill.test");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(save).toHaveBeenCalledWith("header", expect.objectContaining({ name: "" }));
  });
});
