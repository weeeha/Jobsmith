import type { ArtifactMeta } from "@/lib/db/scoped";
import { threeWayMerge, type MergeChunk } from "./merge";
import { twoWayMerge, type TwoWayChunk } from "./two-way";
import { unitsForDiff } from "./units";

export type CarryModel = {
  mode: "three_way" | "two_way";
  chunks: (MergeChunk | TwoWayChunk)[];
  cleanEdits: number;
  open: number;
  summary: string;
};

function threeWaySummary(cleanEdits: number, open: number): string {
  const applied = cleanEdits === 1 ? "1 of your edits applies cleanly." : `${cleanEdits} of your edits apply cleanly.`;
  const needs = open === 0 ? "Nothing needs a choice." : open === 1 ? "1 needs a choice." : `${open} need a choice.`;
  return `${applied} ${needs}`;
}

function twoWaySummary(version: number, choices: number): string {
  const head = `Version ${version} has no saved original, so the app cannot tell which side changed what.`;
  if (choices === 0) return `${head} The two versions read the same.`;
  if (choices === 1) return `${head} 1 change is yours to pick, and it starts on the new text.`;
  return `${head} ${choices} changes are yours to pick, and each starts on the new text.`;
}

// `a` is the version with the person's edits, `b` the newer one. `a.version`
// is only used to name it in the two-way line.
export function buildCarryModel(
  a: { version: number; bodyMd: string; sourceBodyMd: string | null },
  b: { bodyMd: string },
): CarryModel {
  const mine = unitsForDiff(a.bodyMd);
  const theirs = unitsForDiff(b.bodyMd);

  if (a.sourceBodyMd === null) {
    const { chunks, choices } = twoWayMerge(mine, theirs);
    return { mode: "two_way", chunks, cleanEdits: 0, open: choices, summary: twoWaySummary(a.version, choices) };
  }

  const { chunks, cleanEdits, conflicts } = threeWayMerge(unitsForDiff(a.sourceBodyMd), mine, theirs);
  return { mode: "three_way", chunks, cleanEdits, open: conflicts, summary: threeWaySummary(cleanEdits, conflicts) };
}

// Edits can be carried from `a` to `b` when `a` holds an in-app edit, `b` is
// the newest version, and `b` came from outside the editor.
export function canCarry(versions: Pick<ArtifactMeta, "version" | "origin" | "editedAt">[], a: number, b: number): boolean {
  const from = versions.find((v) => v.version === a);
  const to = versions.find((v) => v.version === b);
  if (!from || !to) return false;
  if (from.editedAt === null) return false;
  if (b <= a) return false;
  if (versions.some((v) => v.version > b)) return false;
  return to.origin === "pushed" || to.origin === "pasted" || to.origin === "generated";
}
