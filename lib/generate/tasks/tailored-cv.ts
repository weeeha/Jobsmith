import { clipChars, INPUT_LIMITS } from "@/lib/generate/limits";
import { ARTIFACT_KEYS, NOTE_MAX, type GenWarning } from "@/lib/generate/values";
import { GENERATE_HEADER, ROLE_PACK } from "./header";
import type { TaskSpec } from "./types";

export type TailoredCvInputs = {
  resume: string;
  posting: string;
  fitBrief: string | null;
  note: string | null;
};

const INSTRUCTIONS = `${GENERATE_HEADER}
You rewrite and reorder one candidate's resume into a CV for one job. You rewrite and reorder only: never add a fact the resume does not hold.
${ROLE_PACK.tailored_cv}
Shape: a "# " line with the name, a headline line, "## Summary" with 3 to 4 sentences, "## Experience" with one "### Title, Company" heading per role, a dates line, 2 to 6 bullets per role, then "## Skills".
Reorder roles and bullets so the strongest match to the posting comes first. Lead each role with its best proof point.
Use a keyword from the posting only where a proof point in the resume supports it. Follow the note when one is given.
Return the CV only, with no preface.`;

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "");

export const tailoredCvTask: TaskSpec<TailoredCvInputs> = {
  task: "tailored_cv",
  artifactKind: "cv",
  artifactKey: () => ARTIFACT_KEYS.tailored_cv,
  instructions: INSTRUCTIONS,
  buildPrompt(inputs) {
    const parts = [
      "<resume>",
      clipChars(inputs.resume, INPUT_LIMITS.resume),
      "</resume>",
      "",
      "<posting>",
      clipChars(inputs.posting, INPUT_LIMITS.posting),
      "</posting>",
    ];
    if (inputs.fitBrief) {
      parts.push("", "<fit_brief>", clipChars(inputs.fitBrief, INPUT_LIMITS.fitBrief), "</fit_brief>");
    }
    if (inputs.note) parts.push("", "<note>", clipChars(inputs.note, NOTE_MAX), "</note>");
    return parts.join("\n");
  },
  maxOutputTokens: 4_000,
  timeoutMs: 150_000,
  validate(text, inputs) {
    const resume = plain(inputs.resume);
    const warnings: GenWarning[] = [];
    const seen = new Set<string>();
    for (const line of text.split("\n")) {
      const heading = /^### (.+)$/.exec(line)?.[1];
      if (!heading) continue;
      // The company is what follows the last ", " of the heading.
      const cut = heading.lastIndexOf(", ");
      if (cut === -1) continue;
      const company = heading.slice(cut + 2).trim();
      const key = plain(company);
      if (key === "" || seen.has(key)) continue;
      seen.add(key);
      if (!resume.includes(key)) warnings.push({ code: "cv_company_not_in_resume", detail: company });
    }
    // A CV is never refused for a name the check does not recognize.
    return { warnings, error: null };
  },
};
