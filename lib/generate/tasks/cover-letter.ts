import { clipChars, INPUT_LIMITS } from "@/lib/generate/limits";
import { ARTIFACT_KEYS, NOTE_MAX, type GenWarning } from "@/lib/generate/values";
import { BANNED_PHRASES } from "./banned-phrases";
import { GENERATE_HEADER, ROLE_PACK } from "./header";
import { countWords, type TaskSpec } from "./types";

export type CoverLetterInputs = {
  posting: string;
  resume: string;
  headline: string | null;
  fitBrief: string | null;
  note: string | null;
  contactName: string | null;
  profileName: string;
};

export const LETTER_MAX_WORDS = 350;

const INSTRUCTIONS = `${GENERATE_HEADER}
You write a cover letter for one job from the candidate's own resume.
${ROLE_PACK.cover_letter}
Use the greeting given in the prompt. Write four short paragraphs: a hook, why me, why them, a close. Aim for 180 to 300 words.
Sign with the candidate's name given in the prompt. Name one concrete design artifact from the resume when it has one.
Use a keyword from the posting only when the resume proves it. Follow the note when one is given.
Return the letter only, with no preface and no markdown headings.`;

/** A letter task that checks against a given phrase list; the shipped task uses the owner's. */
export function createCoverLetterTask(banned: readonly string[]): TaskSpec<CoverLetterInputs> {
  return {
    task: "cover_letter",
    artifactKind: "cover_letter",
    artifactKey: () => ARTIFACT_KEYS.cover_letter,
    instructions: INSTRUCTIONS,
    buildPrompt(inputs) {
      const greeting = inputs.contactName ? `Dear ${inputs.contactName},` : "Dear hiring team,";
      const headline = inputs.headline === null ? "" : `${inputs.headline}\n\n`;
      const parts = [
        `Greeting: ${greeting}`,
        `Signed: ${inputs.profileName}`,
        "",
        "<posting>",
        clipChars(inputs.posting, INPUT_LIMITS.posting),
        "</posting>",
        "",
        "<resume>",
        `${headline}${clipChars(inputs.resume, INPUT_LIMITS.resume)}`,
        "</resume>",
      ];
      if (inputs.fitBrief) {
        parts.push("", "<fit_brief>", clipChars(inputs.fitBrief, INPUT_LIMITS.fitBrief), "</fit_brief>");
      }
      if (inputs.note) parts.push("", "<note>", clipChars(inputs.note, NOTE_MAX), "</note>");
      return parts.join("\n");
    },
    maxOutputTokens: 1_200,
    timeoutMs: 90_000,
    validate(text) {
      const warnings: GenWarning[] = [];
      const words = countWords(text);
      if (words > LETTER_MAX_WORDS) warnings.push({ code: "letter_too_long", detail: `${words} words` });
      const lower = text.toLowerCase();
      for (const phrase of banned) {
        if (phrase.trim() !== "" && lower.includes(phrase.toLowerCase())) {
          warnings.push({ code: "letter_banned_phrase", detail: phrase });
        }
      }
      // A letter is never refused for what it says; the person decides.
      return { warnings, error: null };
    },
  };
}

export const coverLetterTask = createCoverLetterTask(BANNED_PHRASES);
