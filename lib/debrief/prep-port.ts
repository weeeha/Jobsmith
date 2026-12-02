import type { Scoped } from "@/lib/db/scoped";
import { type Result, ok, fail } from "@/lib/result";
import { markQuestion, type MarkLevel } from "@/lib/prep/marks";
import {
  createLibraryItem as createLibraryRow,
  createLibraryItemOnce,
  getLibraryItem,
  updateLibraryItem,
  type LibraryKind,
} from "@/lib/library/items";

// The only file in lib/debrief that imports Prep or Library.

export type BankQuestion = {
  questionKey: string;
  text: string;
  number: number;
  section: string | null;
  artifactKey: string;
  bankTitle: string;
  stageId: string | null;
  unfilled: boolean;
  hasAnswer: boolean;
};

export type LibraryItemLite = { id: string; kind: LibraryKind; title: string; questionKey: string | null };

export async function listBankQuestions(s: Scoped, opportunityId: string): Promise<BankQuestion[]> {
  const rows = await s.prepQuestion.listForJob(opportunityId);
  const metas = new Map((await s.artifact.listLatestForOpportunity(opportunityId)).map((m) => [m.key, m]));
  return rows.map((r) => {
    const meta = metas.get(r.artifactKey);
    return {
      questionKey: r.questionKey,
      text: r.question,
      number: r.number,
      section: r.section,
      artifactKey: r.artifactKey,
      bankTitle: meta?.title ?? r.artifactKey,
      stageId: meta?.stageId ?? r.stageId,
      unfilled: r.unfilled,
      hasAnswer: r.hasAnswer,
    };
  });
}

export async function currentMarks(
  s: Scoped,
  opportunityId: string,
  keys: string[],
): Promise<Map<string, MarkLevel>> {
  const wanted = new Set(keys);
  const out = new Map<string, MarkLevel>();
  for (const m of await s.prepMark.listForJob(opportunityId)) {
    if (wanted.has(m.questionKey)) out.set(m.questionKey, m.level);
  }
  return out;
}

export async function setJobMark(
  tx: Scoped,
  input: { opportunityId: string; questionKey: string; level: MarkLevel; markedAt: Date },
): Promise<Result<{ changed: boolean }, "not_found" | "invalid">> {
  const current = await currentMarks(tx, input.opportunityId, [input.questionKey]);
  if (current.get(input.questionKey) === input.level) return ok({ changed: false });
  const result = await markQuestion(tx, {
    scope: "job",
    opportunityId: input.opportunityId,
    questionKey: input.questionKey,
    level: input.level,
    markedAt: input.markedAt,
    drilled: false,
  });
  if (!result.ok) return result;
  return ok({ changed: true });
}

export async function listLibraryItems(s: Scoped): Promise<LibraryItemLite[]> {
  const rows = await s.libraryItem.list({ includeArchived: false });
  return rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, questionKey: r.questionKey }));
}

// A question already saved for the same job returns the existing item, not an error.
// A story has no question, so it has nothing to be unique within and is always created.
export async function createLibraryItem(
  tx: Scoped,
  input: {
    kind: LibraryKind;
    title: string;
    bodyMd: string;
    tags: string[];
    questionKey: string | null;
    opportunityId: string;
    artifactId: string | null;
  },
): Promise<Result<{ id: string }, "invalid">> {
  if (input.questionKey === null) {
    const made = await createLibraryRow(
      tx,
      { kind: input.kind, title: input.title, bodyMd: input.bodyMd, tags: input.tags },
      { sourceOpportunityId: input.opportunityId, sourceArtifactId: input.artifactId },
    );
    if (!made.ok) return made;
    return ok({ id: made.data.id });
  }
  const result = await createLibraryItemOnce(
    tx,
    { kind: input.kind, title: input.title, bodyMd: input.bodyMd, tags: input.tags },
    { questionKey: input.questionKey, sourceOpportunityId: input.opportunityId, sourceArtifactId: input.artifactId },
  );
  if (!result.ok) return result;
  return ok({ id: result.data.id });
}

export async function appendLibraryItem(
  tx: Scoped,
  input: { itemId: string; blockMd: string },
): Promise<Result<null, "not_found" | "invalid">> {
  const item = await getLibraryItem(tx, input.itemId);
  if (!item) return fail("not_found", "This item no longer exists.");
  const result = await updateLibraryItem(tx, item.id, {
    kind: item.kind,
    title: item.title,
    tags: item.tags,
    bodyMd: `${item.bodyMd}\n\n${input.blockMd}`,
  });
  if (!result.ok) return result;
  return ok(null);
}
