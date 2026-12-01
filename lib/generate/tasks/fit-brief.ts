import { clipChars, INPUT_LIMITS } from "@/lib/generate/limits";
import { ARTIFACT_KEYS } from "@/lib/generate/values";
import { GENERATE_HEADER, ROLE_PACK } from "./header";
import type { TaskSpec } from "./types";

export type FitBriefInputs = {
  posting: string;
  resume: string;
  headline: string | null;
  preferencesSummary: string[];
  fit: { score: number; summary: string; pros: string[]; cons: string[] } | null;
  failedFilters: string[];
  companyNotes: string | null;
  research: string | null;
};

export const FIT_BRIEF_HEADINGS = [
  "What they need",
  "Where you match",
  "Gaps and how to address them",
  "Angle for the application",
  "Questions to ask them",
] as const;

const INSTRUCTIONS = `${GENERATE_HEADER}
You write a fit brief: one page that helps a candidate decide how to apply to one job.
${ROLE_PACK.fit_brief}
Use exactly these five headings, as "## " lines, in this order: ${FIT_BRIEF_HEADINGS.map((h) => `"${h}"`).join(", ")}.
Write 400 to 900 words of markdown with short bullets under each heading.
Say what the posting asks for, where the resume shows it, and where it does not. State unknowns as unknown. Use the research and the people notes only when they are given.
Do not score the fit again and do not repeat the posting.`;

function fitBlock(fit: NonNullable<FitBriefInputs["fit"]>, failedFilters: string[]): string {
  return [
    `Score: ${fit.score} of 100`,
    `Summary: ${fit.summary}`,
    ...fit.pros.map((p) => `Pro: ${p}`),
    ...fit.cons.map((c) => `Con: ${c}`),
    ...failedFilters.map((f) => `Does not meet: ${f}`),
  ].join("\n");
}

export const fitBriefTask: TaskSpec<FitBriefInputs> = {
  task: "fit_brief",
  artifactKind: "fit_brief",
  artifactKey: () => ARTIFACT_KEYS.fit_brief,
  instructions: INSTRUCTIONS,
  buildPrompt(inputs) {
    const headline = inputs.headline === null ? "" : `${inputs.headline}\n\n`;
    const parts = [
      "<posting>",
      clipChars(inputs.posting, INPUT_LIMITS.posting),
      "</posting>",
      "",
      "<resume>",
      `${headline}${clipChars(inputs.resume, INPUT_LIMITS.resume)}`,
      "</resume>",
      "",
      "<preferences>",
      inputs.preferencesSummary.length > 0 ? inputs.preferencesSummary.join("\n") : "None stated.",
      "</preferences>",
    ];
    if (inputs.fit !== null) parts.push("", "<fit>", fitBlock(inputs.fit, inputs.failedFilters), "</fit>");
    if (inputs.companyNotes) {
      parts.push("", "<company_notes>", clipChars(inputs.companyNotes, INPUT_LIMITS.companyNotes), "</company_notes>");
    }
    if (inputs.research) {
      parts.push("", "<research>", clipChars(inputs.research, INPUT_LIMITS.research), "</research>");
    }
    return parts.join("\n");
  },
  maxOutputTokens: 2_000,
  timeoutMs: 90_000,
  validate(text) {
    const headings = new Set(
      text
        .split("\n")
        .map((line) => /^##\s+(.*?)\s*$/.exec(line)?.[1]?.toLowerCase())
        .filter((h): h is string => h !== undefined),
    );
    const complete = FIT_BRIEF_HEADINGS.every((h) => headings.has(h.toLowerCase()));
    return { warnings: [], error: complete ? null : "ai_bad_output" };
  },
};
