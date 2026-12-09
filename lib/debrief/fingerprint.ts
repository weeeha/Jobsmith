import { createHash } from "node:crypto";
import { normalizeTarget } from "@/lib/debrief/keys";
import type { StageRow } from "@/lib/db/scoped";
import type { SuggestionKind } from "@/lib/debrief/values";

// Same kind, stage and normalized target give the same fingerprint, so a
// re-pushed file or a retyped form never proposes the same thing twice.
export function fingerprintOf(input: { kind: SuggestionKind; stageId: string | null; target: string }): string {
  const raw = `${input.kind}|${input.stageId ?? ""}|${normalizeTarget(input.target)}`;
  return createHash("sha256").update(raw).digest("hex").slice(0, 16);
}

export const WAITING_NO_STAGE_TEXT = "Follow up after the interview";

export function waitingText(stage: Pick<StageRow, "label"> | null): string {
  return stage ? `Follow up on ${stage.label}` : WAITING_NO_STAGE_TEXT;
}

// The stage a "next round" moves the job to: the next one not skipped.
export function followingStage<S extends Pick<StageRow, "position" | "status">>(stages: S[], stage: Pick<StageRow, "position">): S | null {
  return stages.find((st) => st.position > stage.position && st.status !== "skipped") ?? null;
}

// The one place a suggestion's target is derived: ingest fingerprints new
// candidates with it, and a stage move fingerprints stored rows with it.
// Targets of a stage-bound suggestion (a move to the following stage, the
// waiting follow-up) name the stage they were made for, so the same row
// gives a different target under another stage.
export function targetOf(
  row: { kind: SuggestionKind; payload: unknown; questionKey: string | null },
  ctx: { stage: Pick<StageRow, "id" | "label" | "position"> | null; stages: Pick<StageRow, "position" | "status" | "kind">[] },
): string {
  const p = (row.payload ?? {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  switch (row.kind) {
    case "asked":
      return row.questionKey ?? text(p.askedText);
    case "library":
      return text(p.title);
    case "follow_up": {
      const t = text(p.text);
      const waiting = t === WAITING_NO_STAGE_TEXT || t === waitingText(ctx.stage);
      return waiting ? `waiting:${ctx.stage?.id ?? ""}` : t;
    }
    case "outcome":
      return text(p.summaryMd) !== "" ? text(p.summaryMd) : `rating ${String(p.rating)}`;
    case "pipeline": {
      if (text(p.action) === "close") return `close:${text(p.reason)}`;
      const following = ctx.stage ? followingStage(ctx.stages, ctx.stage) : null;
      return `move:${following?.kind ?? text(p.kind)}`;
    }
  }
}
