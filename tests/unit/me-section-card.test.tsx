// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";

import { saveMeSectionAction } from "@/app/(app)/me/actions";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { AboutCard } from "@/components/me/about-editor";
import { HeaderEditor } from "@/components/me/header-editor";
import { Chips, SkillsTab } from "@/components/me/skills-editor";
import { resolveMeTab } from "@/lib/me/tabs";
import { ExperienceCard } from "@/components/me/experience-editor";
import { EducationCard } from "@/components/me/education-editor";
import { EMPTY_ME, meDisplayName, type MeDoc } from "@/lib/me/doc";
import { MeHeader } from "@/components/me/me-header";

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
    fireEvent.click(screen.getByRole("button", { name: "Edit Senior Product Designer at Fernhill Health" }));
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
    fireEvent.click(screen.getByRole("button", { name: "Edit Senior Product Designer at Fernhill Health" }));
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
  it("starts the name empty and shows the saved name only as a placeholder", async () => {
    save.mockResolvedValue({ ok: true, data: EMPTY_ME });
    wrap(<HeaderEditor me={EMPTY_ME} placeholder="Lena Hartmann" headline="" onClose={vi.fn()} />);
    const name = screen.getByRole("textbox", { name: "Name" }) as HTMLInputElement;
    expect(name.value).toBe("");
    expect(name.placeholder).toBe("Lena Hartmann");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(save).toHaveBeenCalledWith("header", expect.objectContaining({ name: "" }));
  });
});

describe("the page header name", () => {
  const owner = { name: "lena@fernhill.test", email: "lena@fernhill.test" };

  it("never uses an account name that is only the email", () => {
    expect(meDisplayName("", owner)).toBe("");
    expect(meDisplayName("", { name: "Lena Hartmann", email: "lena@fernhill.test" })).toBe("Lena Hartmann");
    expect(meDisplayName("Lena H.", owner)).toBe("Lena H.");
  });

  it("with no name shows Your name, no initial, and Your name as the form placeholder", () => {
    wrap(<MeHeader me={EMPTY_ME} name={meDisplayName("", owner)} headline={null} showFill={false} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Your name");
    expect(screen.queryByText("lena@fernhill.test")).toBeNull();
    expect(screen.queryByText("L")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add location and links" }));
    expect((screen.getByRole("textbox", { name: "Name" }) as HTMLInputElement).placeholder).toBe("Your name");
  });
});

const two: MeDoc = {
  ...EMPTY_ME,
  experience: [
    { id: "old", role: "Junior Designer", company: "Atelier Norte", start: "2016-09", end: "2018-05", points: [] },
    { id: "new", role: "Senior Product Designer", company: "Fernhill Health", start: "2022-03", end: null, points: [] },
    { id: "mid", role: "Product Designer", company: "Quayside Bank", start: "2018-06", end: "2022-02", points: [] },
  ],
};

describe("per-item experience", () => {
  it("lists roles newest first, in the view only", () => {
    wrap(<ExperienceCard me={two} />);
    const names = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(names).toEqual(["Senior Product Designer", "Product Designer", "Junior Designer"]);
  });

  it("opens the form on one role and sends the whole list in stored order", async () => {
    save.mockResolvedValue({ ok: true, data: two });
    wrap(<ExperienceCard me={two} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Product Designer at Quayside Bank" }));
    expect(screen.getAllByRole("textbox", { name: "Role" })).toHaveLength(1);
    fireEvent.change(screen.getByRole("textbox", { name: "Role" }), { target: { value: "Lead Designer" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    const sent = save.mock.calls[0][1] as { experience: { id: string; role: string }[] };
    expect(sent.experience.map((r) => r.id)).toEqual(["old", "new", "mid"]);
    expect(sent.experience[2].role).toBe("Lead Designer");
  });

  it("maps a server path to the open item through its stored index", async () => {
    save.mockResolvedValue({ ok: false, code: "invalid", message: "x", fields: { "experience.2.end": "The end comes before the start." } });
    wrap(<ExperienceCard me={two} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Product Designer at Quayside Bank" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    expect(screen.getByLabelText("End", { exact: false }).getAttribute("aria-invalid")).toBe("true");
  });

  it("Add role opens one empty role and appends it", async () => {
    save.mockResolvedValue({ ok: true, data: two });
    wrap(<ExperienceCard me={two} />);
    fireEvent.click(screen.getByRole("button", { name: "Add role" }));
    expect(screen.getAllByRole("textbox", { name: "Role" })).toHaveLength(1);
    expect((screen.getByRole("textbox", { name: "Role" }) as HTMLInputElement).value).toBe("");
    fireEvent.change(screen.getByRole("textbox", { name: "Role" }), { target: { value: "Designer" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
    });
    const sent = save.mock.calls[0][1] as { experience: { role: string }[] };
    expect(sent.experience).toHaveLength(4);
    expect(sent.experience[3].role).toBe("Designer");
  });

  it("the skill remove button is itself a 24px box, with no pseudo hit area", () => {
    render(<Chips skills={["Figma"]} group="Craft" onRemove={vi.fn()} />);
    const cls = screen.getByRole("button", { name: "Remove Figma from Craft" }).className;
    expect(cls).toContain("size-6");
    expect(cls).not.toContain("after:");
  });

  it("Remove sends the list without that role and announces it", async () => {
    save.mockResolvedValue({ ok: true, data: two });
    wrap(<ExperienceCard me={two} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Remove Junior Designer at Atelier Norte" }));
    });
    const sent = save.mock.calls[0][1] as { experience: { id: string }[] };
    expect(sent.experience.map((r) => r.id)).toEqual(["new", "mid"]);
    expect(toast.success).toHaveBeenCalledWith("Role removed");
  });

  it("moves focus to the card heading after Remove, not the page", async () => {
    save.mockResolvedValue({ ok: true, data: two });
    wrap(<ExperienceCard me={two} />);
    const remove = screen.getByRole("button", { name: "Remove Junior Designer at Atelier Norte" });
    remove.focus();
    await act(async () => {
      fireEvent.click(remove);
    });
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 2, name: "Experience" }));
  });

  it("keeps the role and toasts when Remove fails", async () => {
    save.mockResolvedValue({ ok: false, code: "invalid", message: "Could not save.", fields: {} });
    wrap(<ExperienceCard me={two} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Remove Junior Designer at Atelier Norte" }));
    });
    expect(toast.error).toHaveBeenCalledWith("Could not save.");
    expect(screen.getByText("Junior Designer")).toBeTruthy();
  });
});

describe("per-item education", () => {
  const schooled: MeDoc = {
    ...EMPTY_ME,
    education: [{ id: "e1", school: "Coastline Institute of Design", detail: "BA Communication Design", start: "2012", end: "2016" }],
  };

  it("moves focus to the card heading after Remove, not the page", async () => {
    save.mockResolvedValue({ ok: true, data: EMPTY_ME });
    wrap(<EducationCard me={schooled} />);
    const remove = screen.getByRole("button", { name: "Remove BA Communication Design at Coastline Institute of Design" });
    remove.focus();
    await act(async () => {
      fireEvent.click(remove);
    });
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 2, name: "Education" }));
  });
});

describe("skills", () => {
  const skilled: MeDoc = { ...EMPTY_ME, skills: [{ id: "g1", name: "Craft", skills: ["Figma", "Prototyping"] }] };

  it("adds a skill to a group and saves the whole list", async () => {
    save.mockResolvedValue({ ok: true, data: skilled });
    wrap(<SkillsTab me={skilled} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Add a skill to Craft" }), { target: { value: "Accessibility" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add skill to Craft" }));
    });
    expect(save).toHaveBeenCalledWith("skills", { skills: [{ id: "g1", name: "Craft", skills: ["Figma", "Prototyping", "Accessibility"] }] });
  });

  it("removes one chip and saves the group without it", async () => {
    save.mockResolvedValue({ ok: true, data: skilled });
    wrap(<SkillsTab me={skilled} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Remove Figma from Craft" }));
    });
    expect(save).toHaveBeenCalledWith("skills", { skills: [{ id: "g1", name: "Craft", skills: ["Prototyping"] }] });
  });
});

describe("resolveMeTab", () => {
  it("gives profile for a missing or unknown tab and knows the others", () => {
    expect(resolveMeTab(undefined)).toBe("profile");
    expect(resolveMeTab("nope")).toBe("profile");
    expect(resolveMeTab(["skills"])).toBe("profile");
    expect(resolveMeTab("skills")).toBe("skills");
    expect(resolveMeTab("gaps")).toBe("gaps");
    expect(resolveMeTab("strengths")).toBe("profile");
  });
});
