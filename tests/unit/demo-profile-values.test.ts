import { describe, expect, it } from "vitest";
import { demoProfileValues } from "@/lib/demo/profile-values";
import { DEMO_RESUME_MD } from "@/lib/demo/me-resume";
import { parseMe } from "@/lib/me/doc";
import { readMeFromMarkdown } from "@/lib/me/from-markdown";

describe("demoProfileValues", () => {
  it("marks the demo profile onboarded at the given time and keeps the text", () => {
    const now = new Date("2026-11-22T10:00:00Z");
    const values = demoProfileValues(now);
    expect(values.onboardedAt).toEqual(now);
    expect(values.headline).toBe("Product designer exploring new roles");
    expect(values.resumeMd).toBe(DEMO_RESUME_MD);
    expect(values.resumeMd).toContain("deleted after 24 hours");
  });

  it("carries a Me document that parses clean and agrees with what Fill from resume reads from the resume", () => {
    const { me, resumeMd } = demoProfileValues(new Date("2026-11-22T10:00:00Z"));
    expect(parseMe(me)).toEqual(me);
    expect(me.name).toBe("Lena Hartmann");
    expect(me.experience).toHaveLength(3);
    expect(me.experience.map((r) => r.company)).toEqual(["Fernhill Health", "Quayside Bank", "Atelier Norte"]);
    const read = readMeFromMarkdown(resumeMd);
    expect(read.experience).toHaveLength(3);
    expect(read.experience?.map((r) => [r.role, r.company, r.start, r.end])).toEqual(
      me.experience.map((r) => [r.role, r.company, r.start, r.end]),
    );
    expect(read.skills?.map((g) => g.skills)).toEqual(me.skills.map((g) => g.skills));
    expect(read.about).toBe(me.about);
  });
});
