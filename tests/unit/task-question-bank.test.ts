import { describe, expect, it } from "vitest";
import { QUESTION_COUNTS, questionBankTask, type QuestionBankInputs } from "@/lib/generate/tasks/question-bank";
import { countParsedQuestions } from "@/lib/generate/tasks/question-count";
import { GENERATE_HEADER } from "@/lib/generate/tasks/header";
import { fakeWriteMarkdown } from "@/lib/ai/fake";
import { northwindResume } from "../helpers/resume-fixtures";

const inputs = (over: Partial<QuestionBankInputs> = {}): QuestionBankInputs => ({
  stageKind: "hiring_manager",
  stageLabel: "Hiring manager",
  posting: "Company: Northwind Traders\nRole: Product Designer",
  resume: northwindResume(),
  fitBrief: "## What they need\n\n- A tracking owner.",
  research: null,
  libraryTitles: ["Intro answer"],
  ...over,
});

const bank = (count: number) => fakeWriteMarkdown("question_bank", `Questions: ${count}`) as string;

describe("question bank task", () => {
  it("asks for the counts the spec lists", () => {
    expect(QUESTION_COUNTS).toEqual({ recruiter_screen: 10, hiring_manager: 12, panel_final: 12, portfolio_case: 8 });
    expect(questionBankTask.buildPrompt(inputs())).toContain("Questions: 12");
    expect(questionBankTask.buildPrompt(inputs({ stageKind: "portfolio_case", stageLabel: "Portfolio" }))).toContain("Questions: 8");
    expect(questionBankTask.buildPrompt(inputs({ stageKind: "recruiter_screen" }))).toContain("Questions: 10");
  });

  it("builds the prompt from the tagged inputs", () => {
    expect(questionBankTask.buildPrompt(inputs())).toMatchSnapshot();
  });

  it("states Prep's grammar and the unfilled rule in the instructions", () => {
    const text = questionBankTask.instructions;
    expect(text.startsWith(GENERATE_HEADER)).toBe(true);
    for (const part of ['"## "', '### N. "Question text"', "**Say:**", "**Spine:**", '**Follow-up: "..."**', "**Last line:**", "⚠️", "**Guard:**"]) {
      expect(text).toContain(part);
    }
    expect(text).not.toContain("!");
  });

  it("keys the document by the stage label", () => {
    expect(questionBankTask.artifactKey(inputs({ stageLabel: "Portfolio review" }))).toBe("questions-portfolio-review");
    expect(questionBankTask).toMatchObject({ task: "question_bank", artifactKind: "question_bank", maxOutputTokens: 9000, timeoutMs: 240_000 });
  });

  it("passes the requested count, and exactly half", () => {
    expect(questionBankTask.validate(bank(12), inputs())).toEqual({ warnings: [], error: null });
    expect(questionBankTask.validate(bank(6), inputs()).error).toBeNull();
  });

  it("refuses a bank below half the requested count", () => {
    expect(questionBankTask.validate(bank(5), inputs()).error).toBe("gen_no_questions");
    // 8 asked: half is 4, so 3 fails and 4 passes.
    const portfolio = inputs({ stageKind: "portfolio_case" });
    expect(questionBankTask.validate(bank(3), portfolio).error).toBe("gen_no_questions");
    expect(questionBankTask.validate(bank(4), portfolio).error).toBeNull();
  });

  it("refuses a document with no question heading", () => {
    const none = fakeWriteMarkdown("question_bank", "Questions: 12\nFake bank: none") as string;
    expect(questionBankTask.validate(none, inputs()).error).toBe("gen_no_questions");
  });
});

describe("countParsedQuestions", () => {
  it("counts the question headings Prep's reader finds", () => {
    const text = '## Questions\n\n### 1. "First?"\n\n**Say:** One.\n\n### 2. "Second?"\n\n**Say:** Two.\n';
    expect(countParsedQuestions(text)).toBe(2);
    expect(countParsedQuestions("# No questions here")).toBe(0);
  });
});
