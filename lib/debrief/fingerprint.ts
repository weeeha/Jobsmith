import { createHash } from "node:crypto";
import { normalizeTarget } from "@/lib/debrief/keys";
import type { SuggestionKind } from "@/lib/debrief/values";

// Same kind, stage and normalized target give the same fingerprint, so a
// re-pushed file or a retyped form never proposes the same thing twice.
export function fingerprintOf(input: { kind: SuggestionKind; stageId: string | null; target: string }): string {
  const raw = `${input.kind}|${input.stageId ?? ""}|${normalizeTarget(input.target)}`;
  return createHash("sha256").update(raw).digest("hex").slice(0, 16);
}
