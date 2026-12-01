import { createHash } from "node:crypto";
import type { Scoped } from "@/lib/db/scoped";
import { hardFilters } from "@/lib/fit/hard-filters";
import { loadFitProfile } from "@/lib/fit/profile";
import { parseStoredFit } from "@/lib/fit/stored";
import { preferencesSummaryLines } from "@/lib/preferences/summary";
import type { StageKind } from "@/lib/pipeline/kinds";
import { fail, ok, type Result } from "@/lib/result";
import { clipChars, INPUT_LIMITS } from "./limits";
import type { CoverLetterInputs } from "./tasks/cover-letter";
import type { FitBriefInputs } from "./tasks/fit-brief";
import { QUESTION_COUNTS, type QuestionBankInputs, type QuestionStageKind } from "./tasks/question-bank";
import type { TailoredCvInputs } from "./tasks/tailored-cv";
import { ARTIFACT_KEYS, NOTE_MAX, type WriteTask } from "./values";

export type GenerationInputs = {
  fit_brief: FitBriefInputs;
  tailored_cv: TailoredCvInputs;
  cover_letter: CoverLetterInputs;
  question_bank: QuestionBankInputs;
};

// References only: which versions went in, never what they said. The person's
// own note rides next to it (at most 500 characters), because the run happens
// after the response and has to read it again.
export type GenerationRefs = {
  postingCapturedAt: string | null;
  resumeHash: string;
  artifacts: { key: string; id: string; version: number }[];
  noteHash: string | null;
};

export type StoredInputs = GenerationRefs & { note: string | null };

export type LoadError = "not_found" | "no_resume" | "no_posting" | "invalid";

const sha = (text: string) => createHash("sha256").update(text).digest("hex");

/** The profile has no name column; the resume's top heading is the best name there is. */
export function profileNameFromResume(resumeMd: string): string {
  return /^#\s+(.+?)\s*$/m.exec(resumeMd)?.[1] ?? "not stated";
}

function isQuestionStage(kind: StageKind): kind is QuestionStageKind {
  return Object.prototype.hasOwnProperty.call(QUESTION_COUNTS, kind);
}

/**
 * Reads everything a write task needs from the database, as it is right now.
 * `startGeneration` calls it to decide and to hash; `runGeneration` calls it
 * again so the prompt is built from current rows, not from a copy kept at start.
 */
export async function loadGenerationInputs<T extends WriteTask>(
  s: Scoped,
  task: T,
  input: { opportunityId: string; stageId?: string; note?: string | null },
): Promise<
  Result<
    {
      inputs: GenerationInputs[T];
      refs: GenerationRefs;
      stage: { id: string; kind: StageKind; label: string } | null;
    },
    LoadError
  >
> {
  const note = input.note?.trim() ? input.note.trim() : null;
  if (note !== null && note.length > NOTE_MAX) return fail("invalid", "Keep the note under 500 characters.");

  const opportunity = await s.opportunity.getById(input.opportunityId);
  if (!opportunity) return fail("not_found", "This job no longer exists.");

  let stage: { id: string; kind: StageKind; label: string } | null = null;
  if (task === "question_bank") {
    if (!input.stageId) return fail("invalid", "Pick a stage for the question bank.");
    const found = (await s.stage.listForOpportunity(opportunity.id)).find((row) => row.id === input.stageId);
    if (!found || !isQuestionStage(found.kind)) return fail("invalid", "Pick an interview stage for the question bank.");
    stage = { id: found.id, kind: found.kind, label: found.label };
  }

  const profile = await loadFitProfile(s);
  const posting = opportunity.postingMd;
  if (posting === null || posting.trim() === "") return fail("no_posting", "Add the posting first.");
  const resume = profile.resumeMd;
  if (resume === null || resume.trim() === "") return fail("no_resume", "Add your resume first.");

  const artifacts: GenerationRefs["artifacts"] = [];
  const refOf = (row: { key: string; id: string; version: number }) => artifacts.push({ key: row.key, id: row.id, version: row.version });

  const briefRow = task === "fit_brief" ? null : await s.artifact.getLatest({ opportunityId: opportunity.id }, ARTIFACT_KEYS.fit_brief);
  const fitBrief = briefRow ? clipChars(briefRow.bodyMd, INPUT_LIMITS.fitBrief) : null;
  if (briefRow) refOf(briefRow);

  const refs = (): GenerationRefs => ({
    postingCapturedAt: opportunity.postingCapturedAt?.toISOString() ?? null,
    resumeHash: sha(resume),
    artifacts,
    noteHash: note === null ? null : sha(note),
  });

  if (task === "tailored_cv") {
    const inputs: TailoredCvInputs = { resume, posting, fitBrief, note };
    return ok({ inputs: inputs as GenerationInputs[T], refs: refs(), stage });
  }

  const company = await s.company.getById(opportunity.companyId);
  const companyNotes = company?.notesMd?.trim() ? clipChars(company.notesMd, INPUT_LIMITS.companyNotes) : null;

  if (task === "cover_letter") {
    const links = await s.opportunityPerson.listForOpportunity(opportunity.id);
    const contact = links.find((l) => l.role === "hiring_manager")?.person.name ?? null;
    const inputs: CoverLetterInputs = {
      posting,
      resume,
      headline: profile.headline,
      fitBrief,
      note,
      contactName: contact,
      profileName: profileNameFromResume(resume),
    };
    return ok({ inputs: inputs as GenerationInputs[T], refs: refs(), stage });
  }

  // Research and people notes of the job and of its company, newest versions,
  // twelve thousand characters together.
  const researchParts: string[] = [];
  const metas = [
    ...(await s.artifact.listLatestForOpportunity(opportunity.id)),
    ...(company ? await s.artifact.listLatestForCompany(company.id) : []),
  ].filter((m) => m.kind === "research" || m.kind === "people_notes");
  for (const meta of metas) {
    const row = await s.artifact.getLatest(
      meta.opportunityId ? { opportunityId: meta.opportunityId } : { companyId: meta.companyId! },
      meta.key,
    );
    if (!row) continue;
    refOf(row);
    researchParts.push(`## ${row.title}\n\n${row.bodyMd}`);
  }
  const research = researchParts.length > 0 ? clipChars(researchParts.join("\n\n"), INPUT_LIMITS.research) : null;

  if (task === "question_bank") {
    const library = await s.libraryItem.list({ includeArchived: false });
    const inputs: QuestionBankInputs = {
      stageKind: stage!.kind as QuestionStageKind,
      stageLabel: stage!.label,
      posting,
      resume,
      fitBrief,
      research,
      libraryTitles: library.slice(0, 30).map((item) => item.title),
    };
    return ok({ inputs: inputs as GenerationInputs[T], refs: refs(), stage });
  }

  const storedFit = parseStoredFit(opportunity.fit);
  const filters = hardFilters(
    {
      roleTitle: opportunity.roleTitle,
      location: opportunity.location,
      workMode: opportunity.workMode,
      compMin: opportunity.compMin,
      compMax: opportunity.compMax,
      compCurrency: opportunity.compCurrency,
    },
    profile.preferences,
  );
  const inputs: FitBriefInputs = {
    posting,
    resume,
    headline: profile.headline,
    preferencesSummary: preferencesSummaryLines(profile.preferences),
    fit: storedFit ? { score: storedFit.score, summary: storedFit.summary, pros: storedFit.pros, cons: storedFit.cons } : null,
    failedFilters: filters.failed.map(String),
    companyNotes,
    research,
  };
  return ok({ inputs: inputs as GenerationInputs[T], refs: refs(), stage });
}
