import { clipChars, INPUT_LIMITS } from "@/lib/generate/limits";
import { questionBankKey } from "@/lib/generate/values";
import { GENERATE_HEADER, ROLE_PACK } from "./header";
import { countParsedQuestions } from "./question-count";
import type { TaskSpec } from "./types";

// Per stage kind. Saved, Applied and Offer have no interview, so no bank.
export const QUESTION_COUNTS = {
  recruiter_screen: 10,
  hiring_manager: 12,
  panel_final: 12,
  portfolio_case: 8,
} as const;
export type QuestionStageKind = keyof typeof QUESTION_COUNTS;

export type QuestionBankInputs = {
  stageKind: QuestionStageKind;
  stageLabel: string;
  posting: string;
  resume: string;
  fitBrief: string | null;
  research: string | null;
  libraryTitles: string[];
};

const INSTRUCTIONS = `${GENERATE_HEADER}
You write an interview question bank for one stage of one job, in a fixed markdown grammar that the Prep tab reads.
${ROLE_PACK.question_bank}
Write one "## " section line per theme. Under it, one question per "### N. "Question text"" heading, numbered from 1 across the whole document, in the interviewer's own words and in quotes.
Under each question write: a "**Say:**" block in the first person, built only from the resume; a "**Spine:**" line with the three beats of the answer; one or two "**Follow-up: "..."**" blocks, each with its own "**Say:**" block; and a "**Last line:**" line.
When the resume holds nothing to answer a question, still list it: put the warning sign ⚠️ after the closing quote of the heading, write no "**Say:**" block, and add a "**Guard:**" note asking the candidate for a story.
Write exactly the number of questions the prompt asks for. Return the document only.`;

export const questionBankTask: TaskSpec<QuestionBankInputs> = {
  task: "question_bank",
  artifactKind: "question_bank",
  artifactKey: (inputs) => questionBankKey(inputs.stageLabel),
  instructions: INSTRUCTIONS,
  buildPrompt(inputs) {
    const parts = [
      `Stage: ${inputs.stageLabel}`,
      `Questions: ${QUESTION_COUNTS[inputs.stageKind]}`,
      "",
      "<posting>",
      clipChars(inputs.posting, INPUT_LIMITS.posting),
      "</posting>",
      "",
      "<resume>",
      clipChars(inputs.resume, INPUT_LIMITS.resume),
      "</resume>",
    ];
    if (inputs.fitBrief) {
      parts.push("", "<fit_brief>", clipChars(inputs.fitBrief, INPUT_LIMITS.fitBrief), "</fit_brief>");
    }
    if (inputs.research) {
      parts.push("", "<research>", clipChars(inputs.research, INPUT_LIMITS.research), "</research>");
    }
    if (inputs.libraryTitles.length > 0) {
      parts.push("", "<library>", inputs.libraryTitles.join("\n"), "</library>");
    }
    return parts.join("\n");
  },
  maxOutputTokens: 9_000,
  timeoutMs: 240_000,
  validate(text, inputs) {
    const asked = QUESTION_COUNTS[inputs.stageKind];
    // Half the asked number is the floor: a bank cut short is still useful, one
    // with almost nothing in it is not.
    const found = countParsedQuestions(text);
    return { warnings: [], error: found >= Math.ceil(asked / 2) ? null : "gen_no_questions" };
  },
};
