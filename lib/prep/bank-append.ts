import { type Result, ok, fail } from "@/lib/result";
import type { Scoped } from "@/lib/db/scoped";
import { writeManualVersion } from "@/lib/artifacts/manual";
import { formatDebriefDate } from "@/lib/debrief/keys";
import { ASKED_BANK_KEY, ASKED_BANK_TITLE, INTERVIEW_KINDS } from "@/lib/debrief/values";
import { parseQuestionLine } from "./parse";

export type NewBankQuestion = { question: string; spine: string | null; say: string | null; stageLabel: string };

// The warning marker Prep reads as an unfilled row.
const UNFILLED_MARKER = "⚠️";
const headingFor = (dateLabel: string) => `## Asked on ${dateLabel}, add to the bank`;

function questionBlock(number: number, q: NewBankQuestion): string {
  const text = q.question.replace(/\s+/g, " ").trim();
  const lines = [`### ${number}. "${text}"${q.say ? "" : ` ${UNFILLED_MARKER}`}`, ""];
  if (q.say) lines.push(`**Say:** ${q.say.trim()}`);
  if (q.spine) lines.push(`**Spine:** ${q.spine.trim()}`);
  lines.push(
    q.say
      ? `**Why:** Asked in the ${q.stageLabel}; it held up.`
      : `**Why:** Asked in the ${q.stageLabel}. Write the Say block.`,
  );
  return lines.join("\n");
}

export function buildAskedSection(input: {
  dateLabel: string;
  stageLabel: string;
  startNumber: number;
  questions: NewBankQuestion[];
  joinExisting: boolean;
}): string {
  const blocks = input.questions.map((q, i) => questionBlock(input.startNumber + i, q));
  const head = input.joinExisting ? [] : [headingFor(input.dateLabel), `From the ${input.stageLabel} debrief.`];
  return [...head, ...blocks].join("\n\n") + "\n";
}

export function highestQuestionNumber(bodyMd: string): number {
  let highest = 0;
  for (const line of bodyMd.replace(/\r\n?/g, "\n").split("\n")) {
    if (!line.startsWith("###")) continue;
    const read = parseQuestionLine(line);
    if (read && read.number > highest) highest = read.number;
  }
  return highest;
}

// True when the last `## ` heading of the body is this section's heading, so a
// second Apply on the same day adds to the section instead of repeating it.
function endsUnderHeading(bodyMd: string, heading: string): boolean {
  const lines = bodyMd.replace(/\r\n?/g, "\n").split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/^## /.test(lines[i])) return lines[i].trim() === heading;
  }
  return false;
}

const byNewest = <T extends { updatedAt: Date }>(rows: T[]): T | undefined =>
  [...rows].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];

export async function chooseBank(
  tx: Scoped,
  opportunityId: string,
  debriefedStageId: string,
  preferredKey?: string | null,
): Promise<{ key: string; exists: boolean }> {
  const metas = await tx.artifact.listLatestForOpportunity(opportunityId);
  const banks = metas.filter((m) => m.kind === "question_bank");
  if (preferredKey) return { key: preferredKey, exists: banks.some((b) => b.key === preferredKey) };

  const stages = [...(await tx.stage.listForOpportunity(opportunityId))].sort((a, b) => a.position - b.position);
  const debriefed = stages.find((st) => st.id === debriefedStageId);
  const interviewKinds: readonly string[] = INTERVIEW_KINDS;
  const next = debriefed
    ? stages.find((st) => st.position > debriefed.position && interviewKinds.includes(st.kind) && st.status !== "skipped")
    : undefined;

  const onStage = (stageId: string | undefined) =>
    stageId ? byNewest(banks.filter((b) => b.stageId === stageId)) : undefined;
  const chosen = onStage(next?.id) ?? onStage(debriefedStageId) ?? byNewest(banks);
  if (chosen) return { key: chosen.key, exists: true };
  return { key: ASKED_BANK_KEY, exists: banks.some((b) => b.key === ASKED_BANK_KEY) };
}

// Always appends to the latest body of the bank, so a version that arrived
// after the review keeps its edits; for an addition at the end this is what the
// three-way merge would produce, with the other side's end additions first.
export async function appendAskedToBank(
  tx: Scoped,
  opportunityId: string,
  input: {
    bankKey: string;
    questions: NewBankQuestion[];
    at: Date;
    // The day the section is headed with; the version itself is stamped `at`.
    askedOn?: Date;
    timeZone: string;
    stageLabel: string;
  },
): Promise<Result<{ bankKey: string; version: number; numbers: number[] }, "bank_gone">> {
  const opportunity = await tx.opportunity.lockById(opportunityId);
  if (!opportunity) return fail("bank_gone", "This job no longer exists.");

  const latest = await tx.artifact.getLatest({ opportunityId }, input.bankKey);
  if (!latest && input.bankKey !== ASKED_BANK_KEY) {
    return fail("bank_gone", `The question bank "${input.bankKey}" no longer exists.`);
  }
  if (latest && latest.kind !== "question_bank") {
    return fail("bank_gone", `"${input.bankKey}" is not a question bank.`);
  }
  if (input.questions.length === 0) return ok({ bankKey: input.bankKey, version: latest?.version ?? 0, numbers: [] });

  const dateLabel = formatDebriefDate(input.askedOn ?? input.at, input.timeZone);
  const startNumber = latest ? highestQuestionNumber(latest.bodyMd) + 1 : 1;
  const section = buildAskedSection({
    dateLabel,
    stageLabel: input.stageLabel,
    startNumber,
    questions: input.questions,
    joinExisting: latest ? endsUnderHeading(latest.bodyMd, headingFor(dateLabel)) : false,
  });
  const bodyMd = latest ? `${latest.bodyMd.replace(/\s+$/, "")}\n\n${section}` : section;

  const written = await writeManualVersion(
    tx,
    opportunityId,
    {
      key: input.bankKey,
      kind: latest ? latest.kind : "question_bank",
      title: latest ? latest.title : ASKED_BANK_TITLE,
      stageId: latest ? latest.stageId : null,
      bodyMd,
      fork: true,
    },
    input.at,
  );
  if (!written.ok) return fail("bank_gone", written.message);
  return ok({
    bankKey: input.bankKey,
    version: written.data.version,
    numbers: input.questions.map((_, i) => startNumber + i),
  });
}
