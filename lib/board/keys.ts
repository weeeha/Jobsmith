import type { StageKind } from "@/lib/pipeline/kinds";
import { digitKind, type StageVocabulary } from "@/lib/packs/vocabulary";

export type BoardKeyAction = { type: "move"; kind: StageKind } | { type: "close" };

export function keyToAction(key: string, vocab: StageVocabulary): BoardKeyAction | null {
  if (key.length !== 1) return null;
  if (key === "c" || key === "C") return { type: "close" };
  const kind = digitKind(vocab, Number(key));
  return kind ? { type: "move", kind } : null;
}
