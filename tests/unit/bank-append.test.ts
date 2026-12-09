import { describe, expect, it } from "vitest";
import { buildAskedSection, highestQuestionNumber, type NewBankQuestion } from "@/lib/prep/bank-append";
import { parseQuestionBank } from "@/lib/prep/parse";

const QUESTIONS: NewBankQuestion[] = [
  { question: "How do you decide what not to build?", spine: "evidence first", say: "I cut by evidence.", stageLabel: "Recruiter screen" },
  { question: "What is your notice period?", spine: null, say: null, stageLabel: "Recruiter screen" },
];
const input = (over = {}) => ({
  dateLabel: "3 Nov 2026",
  stageLabel: "Recruiter screen",
  startNumber: 31,
  joinExisting: false,
  questions: QUESTIONS,
  ...over,
});

describe("buildAskedSection", () => {
  it("builds the section with heading, note and a block per question numbered from the start number", () => {
    const md = buildAskedSection(input());
    expect(md).toContain("## Asked on 3 Nov 2026, add to the bank\n\nFrom the Recruiter screen debrief.");
    expect(md).toContain('### 31. "How do you decide what not to build?"');
    expect(md).toContain("**Say:** I cut by evidence.");
    expect(md).toContain("**Spine:** evidence first");
    expect(md).toContain("**Why:** Asked in the Recruiter screen; it held up.");
    expect(md).toContain('### 32. "What is your notice period?" ⚠️');
    expect(md).toContain("**Why:** Asked in the Recruiter screen. Write the Say block.");
    expect(md.endsWith("\n")).toBe(true);
  });

  it("joinExisting omits the heading and note", () => {
    const md = buildAskedSection(input({ joinExisting: true }));
    expect(md).not.toContain("## Asked on");
    expect(md).not.toContain("From the Recruiter screen debrief.");
    expect(md.startsWith('### 31. "How do you decide')).toBe(true);
  });

  it("each question's own stage label goes in its Why line", () => {
    const md = buildAskedSection(
      input({ questions: [{ ...QUESTIONS[0], stageLabel: "Panel final" }], joinExisting: true }),
    );
    expect(md).toContain("**Why:** Asked in the Panel final; it held up.");
  });

  it("collapses line breaks inside a question so the heading stays one line", () => {
    const md = buildAskedSection(input({ questions: [{ ...QUESTIONS[1], question: "What is\nyour notice period?" }] }));
    expect(md).toContain('### 31. "What is your notice period?" ⚠️');
  });
});

describe("highestQuestionNumber", () => {
  it("reads ### N. headings and returns 0 for none", () => {
    expect(highestQuestionNumber('## A\n\n### 3. "One?"\n\ntext\n\n### 12. "Two?"\n### 7. "Three?"\n')).toBe(12);
    expect(highestQuestionNumber("## Only a heading\n\nNothing numbered.")).toBe(0);
  });
});

describe("the section through Prep's parser", () => {
  it("flags the unfilled row and gives the filled one an answer", () => {
    const parsed = parseQuestionBank(buildAskedSection(input()));
    const [filled, unfilled] = parsed.questions;
    expect(parsed.questions.map((q) => q.number)).toEqual([31, 32]);
    expect(filled).toMatchObject({ unfilled: false, hasAnswer: true, spine: "evidence first" });
    expect(unfilled).toMatchObject({ unfilled: true, hasAnswer: false });
    expect(unfilled.question).toBe("What is your notice period?");
  });
});
