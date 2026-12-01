import { productDesignPack } from "@/lib/packs/builtin";
import { STAGE_KIND_LIST, type StageKind } from "@/lib/pipeline/kinds";

// The funnel keeps the product design labels; wiring the active pack into it is outside M33.
let cached: { kind: StageKind; label: string }[] | null = null;

export function funnelStages(): { kind: StageKind; label: string }[] {
  if (!cached) {
    const { stages } = productDesignPack();
    cached = STAGE_KIND_LIST.map((kind) => ({ kind, label: stages[kind].label }));
  }
  return cached;
}
