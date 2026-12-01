import type { CarryOutcome } from "./carry";

// One line per carry. Ids, mode, counts and the outcome only: never document
// text, names or titles.
export function logCarry(
  requestId: string,
  info: { fromId: string; ontoId: string; mode: CarryOutcome["mode"]; chunks: number; conflicts: number; status: string },
): void {
  console.info("[carry]", JSON.stringify({ requestId, ...info }));
}
