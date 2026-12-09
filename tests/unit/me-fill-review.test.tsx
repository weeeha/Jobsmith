// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { toast } from "sonner";

import { proposeMeAction, saveMeSectionAction } from "@/app/(app)/me/actions";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { AboutCard } from "@/components/me/about-editor";
import { EducationCard } from "@/components/me/education-editor";
import { ExperienceCard } from "@/components/me/experience-editor";
import { FillBanner, FillButton, FillProvider } from "@/components/me/fill-review";
import { SkillsSummaryCard } from "@/components/me/skills-editor";
import { EMPTY_ME, type MeDoc } from "@/lib/me/doc";

vi.mock("@/app/(app)/me/actions", () => ({ saveMeSectionAction: vi.fn(), proposeMeAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const save = vi.mocked(saveMeSectionAction);
const propose = vi.mocked(proposeMeAction);

const proposal = {
  about: "I design booking flows for health apps.",
  experience: [
    { id: "p1", role: "Product Designer", company: "Quayside Bank", start: "2018-06", end: "2022-02", points: ["Designed card controls."] },
  ],
  skills: [{ id: "g1", name: "Craft", skills: ["Prototyping", "Accessibility"] }],
  education: [{ id: "e1", school: "Coastline Institute of Design", detail: "BA Communication Design", start: "2012", end: "2016" }],
};

function Page({ me, hasResume = true }: { me: MeDoc; hasResume?: boolean }) {
  return (
    <LiveAnnouncerProvider>
      <FillProvider me={me} hasResume={hasResume} activeTab="profile">
        <FillButton />
        <FillBanner me={me} />
        <AboutCard me={me} />
        <ExperienceCard me={me} />
        <SkillsSummaryCard me={me} postings={{ rows: [], none: [], jobs: 0 }} />
        <EducationCard me={me} />
      </FillProvider>
    </LiveAnnouncerProvider>
  );
}

async function startFill(me: MeDoc = EMPTY_ME) {
  propose.mockResolvedValue({ ok: true, data: { sections: proposal, source: "headings", reason: null } });
  render(<Page me={me} />);
  await act(async () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Fill from resume" })[0]);
  });
}

beforeEach(() => {
  save.mockReset();
  propose.mockReset();
  vi.mocked(toast.success).mockReset();
  vi.mocked(toast.error).mockReset();
  save.mockResolvedValue({ ok: true, data: EMPTY_ME });
});

describe("the first-run card", () => {
  it("offers Fill from resume when every section is empty and a resume is saved", () => {
    render(<Page me={EMPTY_ME} />);
    expect(screen.getByText("Fill your profile from your resume")).toBeTruthy();
    expect(
      screen.getByText("Jobsmith reads your saved resume and proposes About, Experience, Skills and Education. You check each section before anything is kept."),
    ).toBeTruthy();
  });

  it("with no saved resume, the button says to save one in Settings and makes no request", () => {
    render(<Page me={EMPTY_ME} hasResume={false} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Fill from resume" })[0]);
    expect(screen.getAllByText("Save a resume in Settings first.", { exact: false }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Open Settings" })[0].getAttribute("href")).toBe("/settings");
    expect(propose).not.toHaveBeenCalled();
  });
});

describe("fill from resume", () => {
  it("proposes the four sections and counts them", async () => {
    await startFill();
    expect(screen.getByText("Proposed from your resume")).toBeTruthy();
    expect(screen.getByText("From your saved resume. Nothing is kept until you accept it, and the resume itself does not change.")).toBeTruthy();
    expect(screen.getByText("4 sections left to check.")).toBeTruthy();
    expect(screen.getAllByText("Not checked yet")).toHaveLength(4);
    expect(save).not.toHaveBeenCalled();
  });

  it("counts down as sections are accepted or skipped", async () => {
    await startFill();
    const about = screen.getByRole("region", { name: "About" });
    await act(async () => {
      fireEvent.click(within(about).getByRole("button", { name: "Accept" }));
    });
    expect(save).toHaveBeenCalledWith("about", { about: proposal.about });
    expect(screen.getByText("3 sections left to check.")).toBeTruthy();
    const exp = screen.getByRole("region", { name: "Experience" });
    fireEvent.click(within(exp).getByRole("button", { name: "Skip" }));
    expect(screen.getByText("2 sections left to check.")).toBeTruthy();
    // Skipped, then un-skipped, is open again.
    fireEvent.click(within(exp).getByRole("button", { name: "Skip" }));
    expect(screen.getByText("3 sections left to check.")).toBeTruthy();
  });

  it("does not count a section whose save failed", async () => {
    save.mockResolvedValue({ ok: false, code: "invalid", message: "Keep About under 2000 characters.", fields: {} });
    await startFill();
    const about = screen.getByRole("region", { name: "About" });
    await act(async () => {
      fireEvent.click(within(about).getByRole("button", { name: "Accept" }));
    });
    expect(screen.getByText("4 sections left to check.")).toBeTruthy();
    expect(toast.error).toHaveBeenCalledWith("Keep About under 2000 characters.");
  });

  it("Accept all fills only the sections that are empty now", async () => {
    const filled: MeDoc = { ...EMPTY_ME, about: "Already written." };
    await startFill(filled);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Accept all" }));
    });
    const sections = save.mock.calls.map((c) => c[0]);
    expect(sections).toEqual(["experience", "skills", "education"]);
    expect(screen.getByText("1 section left to check.")).toBeTruthy();
  });

  it("Accept all leaves a section whose Change editor is open, with what was typed", async () => {
    await startFill();
    const about = screen.getByRole("region", { name: "About" });
    fireEvent.click(within(about).getByRole("button", { name: "Change" }));
    fireEvent.change(within(about).getByRole("textbox", { name: "About" }), { target: { value: "Edited by hand." } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Accept all" }));
    });
    expect(save.mock.calls.map((c) => c[0])).toEqual(["experience", "skills", "education"]);
    expect((within(about).getByRole("textbox", { name: "About" }) as HTMLTextAreaElement).value).toBe("Edited by hand.");
  });

  it("Accept all waits while a Change editor saves", async () => {
    await startFill();
    let release: () => void = () => {};
    save.mockImplementation(() => new Promise((resolve) => (release = () => resolve({ ok: true, data: EMPTY_ME }))));
    const about = screen.getByRole("region", { name: "About" });
    fireEvent.click(within(about).getByRole("button", { name: "Change" }));
    await act(async () => {
      fireEvent.click(within(about).getByRole("button", { name: "Save" }));
    });
    expect((screen.getByRole("button", { name: "Accept all" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => release());
    expect((screen.getByRole("button", { name: "Accept all" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("reads Replace, and says what it replaces, when the section already has content", async () => {
    const filled: MeDoc = { ...EMPTY_ME, about: "Already written." };
    await startFill(filled);
    const about = screen.getByRole("region", { name: "About" });
    expect(within(about).getByRole("button", { name: "Replace" })).toBeTruthy();
    expect(within(about).getByText("Replaces what you have")).toBeTruthy();
    const exp = screen.getByRole("region", { name: "Experience" });
    expect(within(exp).getByRole("button", { name: "Accept" })).toBeTruthy();
    expect(within(exp).queryByText("Replaces what you have")).toBeNull();
  });

  it("Discard leaves the profile as it was and sends nothing", async () => {
    await startFill();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.queryByText("Proposed from your resume")).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  it("toasts the reason when the resume gives nothing", async () => {
    propose.mockResolvedValue({ ok: false, code: "no_resume", message: "Save a resume in Settings first." });
    render(<Page me={EMPTY_ME} />);
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "Fill from resume" })[0]);
    });
    expect(toast.error).toHaveBeenCalledWith("Save a resume in Settings first.");
    expect(screen.queryByText("Proposed from your resume")).toBeNull();
  });

  it("toasts a retry line when the request itself throws", async () => {
    propose.mockRejectedValue(new Error("model down"));
    render(<Page me={EMPTY_ME} />);
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "Fill from resume" })[0]);
    });
    expect(toast.error).toHaveBeenCalledWith("Could not read your resume. Try again.");
    expect(screen.queryByText("Proposed from your resume")).toBeNull();
  });
});
