// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { AboutView } from "@/components/me/about-editor";
import { EducationView } from "@/components/me/education-editor";
import { ExperienceView } from "@/components/me/experience-editor";
import { MeHeader } from "@/components/me/me-header";
import { Chips, GroupList } from "@/components/me/skills-editor";
import { EMPTY_ME } from "@/lib/me/doc";

vi.mock("@/app/(app)/me/actions", () => ({ saveMeSectionAction: vi.fn(), proposeMeAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

// `break-words` (overflow-wrap: break-word) does not lower a flex item's min-content width, so a
// 60-character token overflowed the Profile tab at 375 in Chromium. `wrap-anywhere` does.
const long = "L".repeat(60);

describe("long unbroken text on the Profile and Skills tabs", () => {
  it("wraps in the header, and its link and location chips can shrink", () => {
    const me = { ...EMPTY_ME, location: long, links: [{ id: "l1", label: long, url: "https://example.com/x" }] };
    render(<MeHeader me={me} name={long} headline={long} showFill={false} />);
    expect(screen.getByRole("heading", { level: 1 }).className).toContain("wrap-anywhere");
    const link = screen.getByRole("link", { name: long });
    expect(link.className).toContain("wrap-anywhere");
    expect(link.className).toContain("min-w-0");
    expect(link.className).not.toContain("break-words");
    const place = screen.getAllByText(long).find((el) => el.tagName === "SPAN");
    expect(place?.className).toContain("wrap-anywhere");
    expect(place?.className).toContain("min-w-0");
    expect(screen.getAllByText(long).find((el) => el.tagName === "P" && el.textContent === long)?.className).toContain("wrap-anywhere");
  });

  it("wraps a role, its company and its points", () => {
    const pts = `Worked on ${"x".repeat(60)}`;
    render(<ExperienceView roles={[{ id: "r1", role: long, company: long, start: "2022-03", end: null, points: [pts] }]} />);
    expect(screen.getByRole("heading", { level: 3 }).className).toContain("wrap-anywhere");
    expect(screen.getByText(long, { selector: "p" }).className).toContain("wrap-anywhere");
    expect(screen.getByText(pts).className).toContain("wrap-anywhere");
  });

  it("wraps an education entry", () => {
    render(<EducationView education={[{ id: "e1", school: long, detail: long, start: "2012", end: "2016" }]} />);
    expect(screen.getByRole("heading", { level: 3 }).className).toContain("wrap-anywhere");
    expect(screen.getByText(long, { selector: "p" }).className).toContain("wrap-anywhere");
  });

  it("wraps About paragraphs, skill chips and group names", () => {
    render(<AboutView about={long} />);
    expect(screen.getByText(long).className).toContain("wrap-anywhere");
  });

  it("lets a long skill chip wrap within its row", () => {
    render(<Chips skills={[long]} />);
    const chip = screen.getByRole("listitem");
    expect(chip.className).toContain("wrap-anywhere");
    expect(chip.className).toContain("max-w-full");
  });

  it("wraps a long group name", () => {
    render(<GroupList groups={[{ id: "g1", name: long, skills: ["Figma"] }]} />);
    expect(screen.getByRole("heading", { level: 3 }).className).toContain("wrap-anywhere");
  });
});
