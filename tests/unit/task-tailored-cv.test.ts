import { describe, expect, it } from "vitest";
import { tailoredCvTask, type TailoredCvInputs } from "@/lib/generate/tasks/tailored-cv";
import { INPUT_LIMITS } from "@/lib/generate/limits";
import { GENERATE_HEADER } from "@/lib/generate/tasks/header";
import { northwindResume } from "../helpers/resume-fixtures";

const inputs: TailoredCvInputs = {
  resume: northwindResume(),
  posting: "Company: Northwind Traders\nRole: Product Designer",
  fitBrief: "## What they need\n\n- A tracking owner.",
  note: "Lead with the tracking work.",
};

describe("tailored CV task", () => {
  it("builds the prompt from the tagged inputs", () => {
    expect(tailoredCvTask.buildPrompt(inputs)).toMatchSnapshot();
  });

  it("clips the resume, posting, fit brief and note", () => {
    const prompt = tailoredCvTask.buildPrompt({
      resume: "r".repeat(30_000),
      posting: "p".repeat(30_000),
      fitBrief: "f".repeat(30_000),
      note: "n".repeat(2_000),
    });
    const between = (tag: string) => new RegExp(`<${tag}>\\n([\\s\\S]*?)\\n</${tag}>`).exec(prompt)![1];
    expect(between("resume")).toHaveLength(INPUT_LIMITS.resume);
    expect(between("posting")).toHaveLength(INPUT_LIMITS.posting);
    expect(between("fit_brief")).toHaveLength(INPUT_LIMITS.fitBrief);
    expect(between("note")).toHaveLength(INPUT_LIMITS.note);
  });

  it("names the section shape and starts with the shared header", () => {
    const text = tailoredCvTask.instructions;
    expect(text.startsWith(GENERATE_HEADER)).toBe(true);
    for (const part of ["## Summary", "## Experience", "### Title, Company", "## Skills", "3 to 4 sentences", "2 to 6 bullets"]) {
      expect(text).toContain(part);
    }
    expect(text).not.toContain("!");
  });

  it("keeps the spec's kind, key, tokens and timeout", () => {
    expect(tailoredCvTask).toMatchObject({ task: "tailored_cv", artifactKind: "cv", maxOutputTokens: 4000, timeoutMs: 150_000 });
    expect(tailoredCvTask.artifactKey(inputs)).toBe("cv");
  });

  it("raises no warning when every company is in the resume", () => {
    const cv = "# Riley Example\n\n## Experience\n\n### Senior Product Designer, Northwind Traders\n\n### Product Designer, Lumen Freight\n";
    expect(tailoredCvTask.validate(cv, inputs)).toEqual({ warnings: [], error: null });
  });

  it("warns about a company the resume does not hold, ignoring case and punctuation", () => {
    const cv = "### Lead Designer, Contoso Imaginary\n### Designer, NORTHWIND-traders\n";
    expect(tailoredCvTask.validate(cv, inputs)).toEqual({
      warnings: [{ code: "cv_company_not_in_resume", detail: "Contoso Imaginary" }],
      error: null,
    });
  });

  it("gives one warning per missing company and never an error", () => {
    const cv = "### A, Contoso Imaginary\n### B, Fabrikam Phantom\n### C, Contoso Imaginary\n### No comma heading\n";
    const result = tailoredCvTask.validate(cv, inputs);
    expect(result.warnings.map((w) => w.detail)).toEqual(["Contoso Imaginary", "Fabrikam Phantom"]);
    expect(result.error).toBeNull();
  });
});
