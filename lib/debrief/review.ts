import type { DebriefRow, DebriefSuggestionRow, Scoped } from "@/lib/db/scoped";
import { type Result, ok, fail } from "@/lib/result";
import type { StageKind } from "@/lib/pipeline/kinds";
import { currentMarks } from "./prep-port";
import { parsePayload, type AskedPayload, type SuggestionPayload } from "./payload";
import {
  SUGGESTION_KINDS,
  type ApplyError,
  type MarkLevel,
  type SuggestionAnalyzer,
  type SuggestionKind,
  type SuggestionStatus,
  type SuggestionWarning,
} from "./values";

// What the user sees today for the target, so a decision is made against the present.
export type LiveTarget = { mark: MarkLevel | null; nextAction: string | null };

export type SuggestionView = {
  id: string;
  kind: SuggestionKind;
  analyzer: SuggestionAnalyzer;
  status: SuggestionStatus;
  payload: SuggestionPayload;
  edited: SuggestionPayload | null;
  quote: string | null;
  warnings: SuggestionWarning[];
  applyError: ApplyError | null;
  applied: boolean;
  position: number;
  live: LiveTarget;
};

export type ReviewView = {
  debrief: DebriefRow;
  rows: DebriefRow[];
  stage: { id: string; label: string; kind: StageKind } | null;
  groups: Record<SuggestionKind, SuggestionView[]>;
  pendingCount: number;
  acceptedUnapplied: number;
  documentTitle: string;
  source: string;
};

export const SOURCE_FORM = "Your quick form";
export const SOURCE_DOCUMENT = "Your debrief";

// The key whose mark an ask would change: the edit wins over what was proposed.
function markKeyOf(row: DebriefSuggestionRow): string | null {
  if (row.kind !== "asked") return null;
  const payload = (row.editedPayload ?? row.payload) as Partial<AskedPayload> | null;
  return payload?.match?.questionKey ?? row.questionKey;
}

export async function loadReview(
  s: Scoped,
  opportunityId: string,
  debriefId: string,
): Promise<Result<ReviewView, "not_found">> {
  const debrief = await s.debrief.getById(debriefId);
  if (!debrief || debrief.opportunityId !== opportunityId) return fail("not_found", "This debrief no longer exists.");
  const opportunity = await s.opportunity.getById(opportunityId);
  if (!opportunity) return fail("not_found", "This job no longer exists.");

  const rows = await s.debrief.listForDocument(opportunityId, debrief.artifactKey);
  const suggestions = (await s.debriefSuggestion.listForDebriefs(rows.map((r) => r.id))).filter(
    (r) => r.status !== "superseded",
  );
  const keys = suggestions.map(markKeyOf).filter((k): k is string => k !== null);
  const marks = await currentMarks(s, opportunityId, keys);

  const groups = Object.fromEntries(SUGGESTION_KINDS.map((k) => [k, [] as SuggestionView[]])) as Record<
    SuggestionKind,
    SuggestionView[]
  >;
  for (const r of suggestions) {
    const key = markKeyOf(r);
    groups[r.kind].push({
      id: r.id,
      kind: r.kind,
      analyzer: r.analyzer,
      status: r.status,
      payload: r.payload as SuggestionPayload,
      edited: (r.editedPayload as SuggestionPayload | null) ?? null,
      quote: r.quote,
      warnings: r.warnings as SuggestionWarning[],
      applyError: r.applyError ?? null,
      applied: r.appliedAt !== null,
      position: r.position,
      live: {
        mark: key ? (marks.get(key) ?? null) : null,
        nextAction: r.kind === "follow_up" ? opportunity.nextAction : null,
      },
    });
  }

  const stageRow = debrief.stageId
    ? ((await s.stage.listForOpportunity(opportunityId)).find((st) => st.id === debrief.stageId) ?? null)
    : null;
  const latest = await s.artifact.getLatest({ opportunityId }, debrief.artifactKey);
  const newest = rows[rows.length - 1] ?? debrief;

  return ok({
    debrief,
    rows,
    stage: stageRow ? { id: stageRow.id, label: stageRow.label, kind: stageRow.kind } : null,
    groups,
    pendingCount: suggestions.filter((r) => r.status === "pending").length,
    acceptedUnapplied: suggestions.filter((r) => r.status === "accepted" && r.appliedAt === null).length,
    documentTitle: latest?.title ?? debrief.artifactKey,
    source: newest.input === "form" ? SOURCE_FORM : SOURCE_DOCUMENT,
  });
}

// A superseded row is gone from the review page, so a decision on it finds nothing.
async function decidable(
  s: Scoped,
  suggestionId: string,
): Promise<Result<DebriefSuggestionRow, "not_found" | "already_applied">> {
  const row = await s.debriefSuggestion.getById(suggestionId);
  if (!row || row.status === "superseded") return fail("not_found", "This suggestion no longer exists.");
  if (row.appliedAt !== null) return fail("already_applied", "This suggestion is already applied.");
  return ok(row);
}

export async function decideSuggestion(
  s: Scoped,
  suggestionId: string,
  decision: "accept" | "reject" | "reset",
  now: Date = new Date(),
): Promise<Result<null, "not_found" | "already_applied">> {
  const found = await decidable(s, suggestionId);
  if (!found.ok) return found;
  const next =
    decision === "reset"
      ? { status: "pending" as const, decidedAt: null }
      : { status: decision === "accept" ? ("accepted" as const) : ("rejected" as const), decidedAt: now };
  // A fresh decision clears an earlier failed apply, so the row is tried again.
  const changed = await s.debriefSuggestion.updateUnapplied(suggestionId, { ...next, applyError: null });
  if (!changed) return fail("already_applied", "This suggestion is already applied.");
  return ok(null);
}

export async function decideGroup(
  s: Scoped,
  debriefId: string,
  kind: SuggestionKind,
  now: Date = new Date(),
): Promise<Result<{ accepted: number }, "not_found">> {
  return s.transaction(async (tx) => {
    const debrief = await tx.debrief.getById(debriefId);
    if (!debrief) return fail("not_found", "This debrief no longer exists.");
    const rows = await tx.debrief.listForDocument(debrief.opportunityId, debrief.artifactKey);
    const pending = (await tx.debriefSuggestion.listForDebriefs(rows.map((r) => r.id))).filter(
      (r) => r.kind === kind && r.status === "pending",
    );
    const accepted = await tx.debriefSuggestion.updateManyUnapplied(
      pending.map((r) => r.id),
      { status: "accepted", decidedAt: now },
    );
    return ok({ accepted });
  });
}

export async function editSuggestion(
  s: Scoped,
  suggestionId: string,
  payload: unknown,
  now: Date = new Date(),
): Promise<Result<null, "not_found" | "already_applied" | "invalid">> {
  const found = await decidable(s, suggestionId);
  if (!found.ok) return found;
  const parsed = parsePayload(found.data.kind, payload);
  if (!parsed.ok) return parsed;
  const changed = await s.debriefSuggestion.updateUnapplied(suggestionId, {
    editedPayload: parsed.data,
    status: "accepted",
    decidedAt: now,
    applyError: null,
  });
  if (!changed) return fail("already_applied", "This suggestion is already applied.");
  return ok(null);
}

export async function setOccurredAt(s: Scoped, debriefId: string, at: Date): Promise<Result<null, "not_found">> {
  return s.transaction(async (tx) => {
    const debrief = await tx.debrief.getById(debriefId);
    if (!debrief) return fail("not_found", "This debrief no longer exists.");
    for (const row of await tx.debrief.listForDocument(debrief.opportunityId, debrief.artifactKey)) {
      await tx.debrief.update(row.id, { occurredAt: at });
    }
    return ok(null);
  });
}

// Leaving pending rows pending: reviewing is not deciding.
export async function markReviewed(
  s: Scoped,
  debriefId: string,
  now: Date = new Date(),
): Promise<Result<null, "not_found">> {
  return s.transaction(async (tx) => {
    const debrief = await tx.debrief.getById(debriefId);
    if (!debrief) return fail("not_found", "This debrief no longer exists.");
    for (const row of await tx.debrief.listForDocument(debrief.opportunityId, debrief.artifactKey)) {
      await tx.debrief.update(row.id, { reviewedAt: now });
    }
    return ok(null);
  });
}
