import { diff3Merge, diffIndices } from "node-diff3";

// A three-way merge over diff units. `mine` is the version the person edited,
// `base` is the body that edit started from, `theirs` is the newer version
// that arrived from outside. Units keep their trailing separator, so joining
// the units of every chunk gives the merged text.
export type MergeChunk =
  | { type: "ok"; units: string[] }
  | { type: "conflict"; id: number; base: string[]; mine: string[]; theirs: string[] };

export type ThreeWayResult = { chunks: MergeChunk[]; cleanEdits: number; conflicts: number };

// diff3 calls two edits on neighbouring lines a conflict, as git does. The
// product rule is that edits to different lines never need a choice, so every
// unit is followed by an unchanged marker: two neighbouring edits are then
// separated by common text and merge cleanly. The marker is stripped again
// before anything leaves this file. It cannot equal a unit, because units
// are text lines and the marker holds a NUL.
const SEP = "\u0000sep\u0000";

function pad(units: string[]): string[] {
  return units.flatMap((unit) => [unit, SEP]);
}

function unpad(units: string[]): string[] {
  return units.filter((unit) => unit !== SEP);
}

export function threeWayMerge(base: string[], mine: string[], theirs: string[]): ThreeWayResult {
  const paddedBase = pad(base);
  const paddedMine = pad(mine);
  const regions = diff3Merge<string>(paddedMine, paddedBase, pad(theirs), { excludeFalseConflicts: true });

  const chunks: MergeChunk[] = [];
  const conflictSpans: Array<[number, number]> = [];
  let conflicts = 0;
  for (const region of regions) {
    if (region.conflict) {
      const { a, o, b, oIndex } = region.conflict;
      const mineUnits = unpad(a);
      const theirsUnits = unpad(b);
      // Once the markers are gone, both sides can turn out identical.
      if (mineUnits.join("") === theirsUnits.join("")) {
        if (mineUnits.length > 0) chunks.push({ type: "ok", units: mineUnits });
        continue;
      }
      conflicts += 1;
      conflictSpans.push([oIndex, oIndex + o.length]);
      chunks.push({ type: "conflict", id: conflicts, base: unpad(o), mine: mineUnits, theirs: theirsUnits });
    } else {
      const units = unpad(region.ok);
      if (units.length > 0) chunks.push({ type: "ok", units });
    }
  }

  // Each region where mine differs from base is one of the person's edits.
  // It applies cleanly unless its base range touches a conflict (boundaries
  // included), because then the merge could not place it without a choice.
  let cleanEdits = 0;
  for (const edit of diffIndices(paddedBase, paddedMine)) {
    const [start, length] = edit.buffer1;
    const end = start + length;
    const touchesConflict = conflictSpans.some(([from, to]) => start <= to && end >= from);
    if (!touchesConflict) cleanEdits += 1;
  }

  return { chunks, cleanEdits, conflicts };
}
