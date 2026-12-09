import type { Scoped } from "@/lib/db/scoped";
import type { StageKind } from "@/lib/pipeline/kinds";
import { INTERVIEW_KINDS } from "./values";

export type DebriefBlockState = "none" | "pending" | "applied" | "reviewed";

export type DebriefBlockRow = {
  stageId: string;
  stageLabel: string;
  stageKind: StageKind;
  scheduledAt: Date | null;
  latestDebriefId: string | null;
  state: DebriefBlockState;
  toReview: number;
  appliedAt: Date | null;
};

const INTERVIEWS: readonly StageKind[] = INTERVIEW_KINDS;

// One row per interview that has happened, or that already has a debrief
// (a pushed file can name an interview that was never scheduled). Saved,
// Applied and Offer have no interview to write about.
export async function listDebriefRows(s: Scoped, opportunityId: string, now: Date): Promise<DebriefBlockRow[]> {
  const stages = await s.stage.listForOpportunity(opportunityId);
  const debriefs = await s.debrief.listForOpportunity(opportunityId);
  const suggestions = await s.debriefSuggestion.listForDebriefs(debriefs.map((d) => d.id));

  const rows: DebriefBlockRow[] = [];
  for (const stage of stages) {
    if (!INTERVIEWS.includes(stage.kind)) continue;
    const own = debriefs.filter((d) => d.stageId === stage.id);
    const happened = stage.status !== "skipped" && stage.scheduledAt !== null && stage.scheduledAt <= now;
    if (!happened && own.length === 0) continue;

    const latest = own.reduce<(typeof own)[number] | null>(
      (best, d) => (best === null || d.createdAt > best.createdAt ? d : best),
      null,
    );
    const ids = new Set(own.map((d) => d.id));
    // Quick form answers start accepted, so an accepted row that was never
    // applied still waits for the user just like a pending one.
    const toReview = suggestions.filter(
      (r) => ids.has(r.debriefId) && (r.status === "pending" || (r.status === "accepted" && r.appliedAt === null)),
    ).length;
    const appliedAt = own.reduce<Date | null>((best, d) => (d.appliedAt && (!best || d.appliedAt > best) ? d.appliedAt : best), null);
    const reviewed = own.some((d) => d.reviewedAt !== null);

    let state: DebriefBlockState = "none";
    if (latest) {
      if (toReview === 0 && appliedAt) state = "applied";
      else if (toReview > 0 && !reviewed) state = "pending";
      else state = "reviewed";
    }
    rows.push({
      stageId: stage.id,
      stageLabel: stage.label,
      stageKind: stage.kind,
      scheduledAt: stage.scheduledAt,
      latestDebriefId: latest?.id ?? null,
      state,
      toReview,
      appliedAt,
    });
  }
  return rows;
}
