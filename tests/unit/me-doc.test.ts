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

  it("one bad point or skill does not drop its role or group", () => {
    const doc = parseMe({
      experience: [role(1, { points: ["good", "x".repeat(301), "also good", 5] })],
      skills: [{ id: "g1", name: "All", skills: [...Array.from({ length: 35 }, (_, i) => `s${i}`), ""] }],
    });
    expect(doc.experience[0].points).toEqual(["good", "also good"]);
    expect(doc.skills[0].skills).toHaveLength(30);
  });

  it("an old-shape document reads as empty lists", () => {
    const doc = parseMe({ skills: ["Figma"], experience: "x" });
    expect(doc.skills).toEqual([]);
    expect(doc.experience).toEqual([]);
  });

  const dated = (start: string, end: string | null) => ({
    experience: [{ id: "a", role: "R", company: "C", start, end, points: [] }],
  });
  const studied = (start: string, end: string | null) => ({
    education: [{ id: "a", school: "S", detail: "", start, end }],
  });
  it.each([
    ["2020-06", "2020-12", true],
    ["2020-06", "2020", true],
    ["2020", "2020-03", true],
    ["2020-06", "2020-03", false],
    ["2021", "2020-12", false],
    ["2020-06", "2019", false],
  ])("roles and education compare dates: %s to %s saves=%s", (start, end, saves) => {
    expect(meSectionSchemas.experience.safeParse(dated(start, end)).success).toBe(saves);
    expect(meSectionSchemas.education.safeParse(studied(start, end)).success).toBe(saves);
  });

  it("an id-less item gets the same id on every read", () => {
    const raw = { experience: [{ role: "R", company: "C", start: "2020", end: null, points: ["a"] }, { role: "R", company: "C", start: "2020", end: null, points: ["a"] }] };
    const a = parseMe(raw);
    const b = parseMe(raw);
    expect(a.experience.map((r) => r.id)).toEqual(b.experience.map((r) => r.id));
    expect(new Set(a.experience.map((r) => r.id)).size).toBe(2);
  });

  it("a duplicate id is refused on save and deduped on read", () => {
    const two = { experience: [role(1, { id: "same" }), role(2, { id: "same" })] };
    expect(meSectionSchemas.experience.safeParse(two).success).toBe(false);
    const ids = parseMe(two).experience.map((r) => r.id);
    expect(new Set(ids).size).toBe(2);
    expect(parseMe(two).experience.map((r) => r.id)).toEqual(ids);
  });
});
