import type { StageKind } from "@/lib/pipeline/kinds";
import { STAGE_KIND_LIST } from "@/lib/pipeline/kinds";
import type { Pack } from "./schema";

// Client-safe: types and the kind list only. Kinds and their order stay in code; a pack names them.
export type StageVocabulary = {
  packId: string;
  packVersion: number;
  stages: { kind: StageKind; label: string; column: string; hidden: boolean }[];
};

export function vocabularyOf(pack: Pack): StageVocabulary {
  return {
    packId: pack.id,
    packVersion: pack.version,
    stages: STAGE_KIND_LIST.map((kind) => {
      const stage = pack.stages[kind];
      return { kind, label: stage.label, column: stage.column, hidden: stage.hidden };
    }),
  };
}

function entry(v: StageVocabulary, kind: StageKind): StageVocabulary["stages"][number] {
  const found = v.stages.find((s) => s.kind === kind);
  if (!found) throw new Error(`Unknown stage kind: ${kind}`);
  return found;
}

export function labelFor(v: StageVocabulary, kind: StageKind): string {
  return entry(v, kind).label;
}

export function columnFor(v: StageVocabulary, kind: StageKind): string {
  return entry(v, kind).column;
}

export function visibleKinds(v: StageVocabulary): StageKind[] {
  return v.stages.filter((s) => !s.hidden).map((s) => s.kind);
}

// Visible kinds in kind order, plus a hidden kind while a card sits in it.
export function boardColumns(v: StageVocabulary, cardKinds: readonly StageKind[]): StageKind[] {
  return v.stages.filter((s) => !s.hidden || cardKinds.includes(s.kind)).map((s) => s.kind);
}

// Digits 1 to 9 number the visible columns in order.
export function digitKind(v: StageVocabulary, digit: number): StageKind | null {
  if (!Number.isInteger(digit) || digit < 1) return null;
  return visibleKinds(v)[digit - 1] ?? null;
}
