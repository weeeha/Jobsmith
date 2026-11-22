import { describe, expect, it } from "vitest";
import { describeInputs } from "@/lib/generate/describe";

const base = { task: "tailored_cv" as const, hasResume: true, postingCapturedAt: new Date("2026-10-03T12:00:00Z"), fitBrief: { version: 2 }, stageLabel: null };

describe("describeInputs", () => {
  it("lists the resume, the posting date and the fit brief version in that order", () => {
    expect(describeInputs(base)).toBe("Your resume, the posting captured 3 Oct, Fit brief version 2");
  });

  it("leaves out the fit brief when there is none, and for the fit brief itself", () => {
    expect(describeInputs({ ...base, fitBrief: null })).toBe("Your resume, the posting captured 3 Oct");
    expect(describeInputs({ ...base, task: "fit_brief" })).toBe("Your resume, the posting captured 3 Oct");
  });

  it("names the stage for a question bank and copes with no capture date", () => {
    expect(describeInputs({ ...base, task: "question_bank", stageLabel: "Hiring manager", postingCapturedAt: null })).toBe(
      "Your resume, the posting, Fit brief version 2, the Hiring manager stage",
    );
  });
});
