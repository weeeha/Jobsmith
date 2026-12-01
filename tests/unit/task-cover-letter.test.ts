import { describe, expect, it } from "vitest";
import { coverLetterTask, createCoverLetterTask, type CoverLetterInputs } from "@/lib/generate/tasks/cover-letter";
import { GENERATE_HEADER } from "@/lib/generate/tasks/header";
import { BANNED_PHRASES } from "@/lib/generate/tasks/banned-phrases";

const inputs: CoverLetterInputs = {
  posting: "Company: Northwind Traders\nRole: Product Designer",
  resume: "# Riley Example\n\n- Led a tracking redesign.",
  headline: "Product designer in Montreal",
  fitBrief: "## What they need\n\n- A tracking owner.",
  note: "Mention the dispatcher sessions.",
  contactName: "Casey Example",
  profileName: "Riley Example",
};

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");

describe("cover letter task", () => {
  it("builds the prompt from the tagged inputs", () => {
    expect(coverLetterTask.buildPrompt(inputs)).toMatchSnapshot();
  });

  it("greets the contact by name, or the hiring team", () => {
    expect(coverLetterTask.buildPrompt(inputs)).toContain("Greeting: Dear Casey Example,");
    expect(coverLetterTask.buildPrompt({ ...inputs, contactName: null })).toContain("Greeting: Dear hiring team,");
    expect(coverLetterTask.buildPrompt(inputs)).toContain("Signed: Riley Example");
  });

  it("puts the note in <note> tags, clipped to 500 characters", () => {
    const prompt = coverLetterTask.buildPrompt({ ...inputs, note: "n".repeat(900) });
    expect(/<note>\n(n+)\n<\/note>/.exec(prompt)![1]).toHaveLength(500);
    expect(coverLetterTask.buildPrompt({ ...inputs, note: null })).not.toContain("<note>");
  });

  it("starts the instructions with the shared header and holds no exclamation mark", () => {
    expect(coverLetterTask.instructions.startsWith(GENERATE_HEADER)).toBe(true);
    expect(coverLetterTask.instructions).not.toContain("!");
    expect(coverLetterTask.buildPrompt({ ...inputs, note: null })).not.toContain("!");
  });

  it("keeps the spec's kind, key, tokens and timeout", () => {
    expect(coverLetterTask).toMatchObject({ task: "cover_letter", artifactKind: "cover_letter", maxOutputTokens: 1200, timeoutMs: 90_000 });
    expect(coverLetterTask.artifactKey(inputs)).toBe("cover-letter");
  });

  it("warns over 350 words and not at 350", () => {
    expect(coverLetterTask.validate(words(351), inputs)).toEqual({
      warnings: [{ code: "letter_too_long", detail: "351 words" }],
      error: null,
    });
    expect(coverLetterTask.validate(words(350), inputs).warnings).toEqual([]);
  });

  it("warns about a banned phrase from an injected list, ignoring case", () => {
    const task = createCoverLetterTask(["passionate about", "synergy"]);
    const result = task.validate("I am PASSIONATE ABOUT design. Dear team.", inputs);
    expect(result.warnings).toEqual([{ code: "letter_banned_phrase", detail: "passionate about" }]);
    expect(result.error).toBeNull();
  });

  it("never returns an error, whatever the letter says", () => {
    const task = createCoverLetterTask(["a"]);
    expect(task.validate("", inputs).error).toBeNull();
    expect(task.validate(words(900), inputs).error).toBeNull();
  });

  it("ships with an empty banned list until the owner supplies one", () => {
    expect(BANNED_PHRASES).toEqual([]);
  });
});
