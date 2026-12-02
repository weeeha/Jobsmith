import { createHash } from "node:crypto";
import { normalizeTarget } from "@/lib/debrief/keys";
import type { SuggestionKind } from "@/lib/debrief/values";

// Same kind, stage and normalized target give the same fingerprint, so a
// re-pushed file or a retyped form never proposes the same thing twice.
export function fingerprintOf(input: { kind: SuggestionKind; stageId: string | null; target: string }): string {
  const raw = `${input.kind}|${input.stageId ?? ""}|${normalizeTarget(input.target)}`;
  return createHash("sha256").update(raw).digest("hex").slice(0, 16);
}

// The target ingest fingerprinted a stored suggestion by, rebuilt from its
// payload, so a decided row can be re-fingerprinted when its stage changes.
export function targetOfSuggestion(row: { kind: SuggestionKind; payload: unknown; questionKey: string | null }): string {
  const p = (row.payload ?? {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  switch (row.kind) {
    case "asked":
      return row.questionKey ?? text(p.askedText);
    case "library":
      return text(p.title);
    case "follow_up":
      return text(p.text);
    case "outcome":
      return text(p.summaryMd) !== "" ? text(p.summaryMd) : `rating ${String(p.rating)}`;
    case "pipeline":
      return `${text(p.action)}:${text(p.action) === "move" ? text(p.kind) : text(p.reason)}`;
  }
}
