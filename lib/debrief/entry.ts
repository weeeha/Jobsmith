import type { Scoped, StageRow } from "@/lib/db/scoped";
import type { StageKind } from "@/lib/pipeline/kinds";
import { defaultDebriefStage } from "./save";

export type EntryStage = { id: string; label: string; kind: StageKind; scheduledAt: Date | null };
export type BankQuestion = {
  bankKey: string;
  bankTitle: string;
  // Numbers restart in each section, so a question is named by bank, section and number.
  section: string | null;
  number: number;
  question: string;
  questionKey: string;
};

// The option group a question sits in: its bank, and its section when it has one.
export function questionGroup(q: BankQuestion): string {
  return q.section ? `${q.bankTitle}: ${q.section}` : q.bankTitle;
}
export type BankOption = { key: string; title: string };

export type DebriefEntryModel = {
  opportunityId: string;
  slug: string;
  roleTitle: string;
  companyName: string;
  stages: EntryStage[];
  stageId: string | null;
  questions: BankQuestion[];
  banks: BankOption[];
};

const NOT_OFFERED: readonly StageKind[] = ["saved", "applied"];

export function offeredStages(stages: StageRow[]): EntryStage[] {
  return stages
    .filter((st) => !NOT_OFFERED.includes(st.kind))
    .map((st) => ({ id: st.id, label: st.label, kind: st.kind, scheduledAt: st.scheduledAt }));
}

// Every question in the job's banks, in bank then number order, for the
// "Pick a question from your bank" list and the edit dialog's match list.
export async function bankQuestionsFor(s: Scoped, opportunityId: string): Promise<{ questions: BankQuestion[]; banks: BankOption[] }> {
  const metas = (await s.artifact.listLatestForOpportunity(opportunityId)).filter((m) => m.kind === "question_bank");
  const titles = new Map(metas.map((m) => [m.key, m.title]));
  const rows = await s.prepQuestion.listForJob(opportunityId);
  const questions = rows
    .filter((r) => titles.has(r.artifactKey))
    .map((r) => ({ bankKey: r.artifactKey, bankTitle: titles.get(r.artifactKey)!, section: r.section, number: r.number, question: r.question, questionKey: r.questionKey }));
  return { questions, banks: metas.map((m) => ({ key: m.key, title: m.title })) };
}

// The entry page's data. The stage in the URL wins when it is one this job
// offers; otherwise the latest interview that happened and has no debrief.
export async function loadDebriefEntry(
  s: Scoped,
  slug: string,
  stageParam: string | null,
  now: Date,
): Promise<DebriefEntryModel | null> {
  const opportunity = await s.opportunity.getBySlug(slug);
  if (!opportunity) return null;
  const company = await s.company.getById(opportunity.companyId);
  const stageRows = await s.stage.listForOpportunity(opportunity.id);
  const stages = offeredStages(stageRows);
  const debriefed = new Set(
    (await s.debrief.listForOpportunity(opportunity.id)).map((d) => d.stageId).filter((id): id is string => id !== null),
  );
  const fromUrl = stageParam && stages.some((st) => st.id === stageParam) ? stageParam : null;
  const current = opportunity.currentStageId;
  const stageId = fromUrl ?? (current ? defaultDebriefStage(stageRows, current, debriefed, now) : null);
  const { questions, banks } = await bankQuestionsFor(s, opportunity.id);
  return {
    opportunityId: opportunity.id,
    slug: opportunity.slug,
    roleTitle: opportunity.roleTitle,
    companyName: company?.name ?? "",
    stages,
    stageId,
    questions,
    banks,
  };
}
