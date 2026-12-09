import { describe, expect, it } from "vitest";
import { debriefKeyFor, formatDebriefDate, normalizeTarget, questionKeyOf } from "@/lib/debrief/keys";
import { questionKey } from "@/lib/prep/question-key";

describe("debrief keys", () => {
  it("questionKeyOf equals Prep's questionKey", () =>
    expect(questionKeyOf("How do you decide what not to build?")).toBe(
      questionKey("How do you decide what not to build?"),
    ));

  it("normalizeTarget lowers case, drops quotes and punctuation, keeps one space", () =>
    expect(normalizeTarget("“How   many, people ship it?”")).toBe("how many people ship it"));

  it("formatDebriefDate uses fixed month names and the zone's calendar day", () => {
    expect(formatDebriefDate(new Date("2026-09-03T12:00:00Z"), "UTC")).toBe("3 Sep 2026");
    expect(formatDebriefDate(new Date("2026-11-03T02:30:00Z"), "America/Toronto")).toBe("2 Nov 2026");
  });

  it("debriefKeyFor slugs the label and adds -2 when another stage holds the key", () => {
    expect(debriefKeyFor({ id: "a", label: "Recruiter screen" }, [])).toBe("debrief-recruiter-screen");
    expect(
      debriefKeyFor({ id: "b", label: "Recruiter screen" }, [{ key: "debrief-recruiter-screen", stageId: "a" }]),
    ).toBe("debrief-recruiter-screen-2");
    expect(
      debriefKeyFor({ id: "a", label: "Recruiter screen" }, [{ key: "debrief-recruiter-screen", stageId: "a" }]),
    ).toBe("debrief-recruiter-screen");
  });

  it("debriefKeyFor keeps counting past a taken -2", () =>
    expect(
      debriefKeyFor({ id: "c", label: "Panel" }, [
        { key: "debrief-panel", stageId: "a" },
        { key: "debrief-panel-2", stageId: "b" },
      ]),
    ).toBe("debrief-panel-3"));
});
