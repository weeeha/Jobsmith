import { describe, expect, it } from "vitest";
import { EMPTY_ME, isMeEmpty, meSectionSchemas, parseMe } from "@/lib/me/doc";

const role = (n: number, extra: Record<string, unknown> = {}) => ({
  id: `r${n}`, role: `Role ${n}`, company: "Fernhill Health", start: "2020", end: null, points: [], ...extra,
});

describe("me document", () => {
  it("an empty column reads as EMPTY_ME", () => {
    expect(parseMe({})).toEqual(EMPTY_ME);
    expect(parseMe(null)).toEqual(EMPTY_ME);
    expect(parseMe("junk")).toEqual(EMPTY_ME);
    expect(isMeEmpty(EMPTY_ME, "header")).toBe(true);
  });

  it("a bad item is dropped and the rest reads", () => {
    const doc = parseMe({ experience: [role(1), role(2, { start: "last year" }), role(3)], about: 5 });
    expect(doc.experience.map((r) => r.id)).toEqual(["r1", "r3"]);
    expect(doc.about).toBe("");
  });

  it("lists are cut to their limits", () => {
    const doc = parseMe({
      experience: Array.from({ length: 25 }, (_, i) => role(i)),
      links: Array.from({ length: 9 }, (_, i) => ({ id: `l${i}`, label: "x", url: "https://a.example" })),
      about: "a".repeat(5000),
    });
    expect(doc.experience).toHaveLength(20);
    expect(doc.links).toHaveLength(6);
    expect(doc.about).toBe("");
  });

  it("a javascript: link is refused on save and dropped on read", () => {
    const bad = { id: "l1", label: "Site", url: "javascript:alert(1)" };
    expect(meSectionSchemas.header.safeParse({ name: "", headline: "", location: "", links: [bad] }).success).toBe(false);
    expect(parseMe({ links: [bad, { id: "l2", label: "Ok", url: "https://a.example" }] }).links.map((l) => l.id)).toEqual(["l2"]);
  });

  it("a skill listed twice ignoring case is refused on save", () => {
    const groups = [
      { id: "g1", name: "Design", skills: ["Figma"] },
      { id: "g2", name: "Tools", skills: ["figma"] },
    ];
    expect(meSectionSchemas.skills.safeParse({ skills: groups }).success).toBe(false);
    expect(parseMe({ skills: groups }).skills.flatMap((g) => g.skills)).toEqual(["Figma"]);
  });

  it("makes an id when a saved item has none", () => {
    const r = meSectionSchemas.education.parse({ education: [{ school: "Atelier Norte", detail: "", start: "2010", end: "2014" }] });
    expect((r as { education: { id: string }[] }).education[0].id).toMatch(/^[0-9a-f-]{36}$/);
  });
});
