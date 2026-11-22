import { diffIndices } from "node-diff3";

// The fallback when a version has no saved original: without a base the app
// cannot tell which side changed what, so every place the two texts differ
// is a choice.
export type TwoWayChunk =
  | { type: "same"; units: string[] }
  | { type: "choice"; id: number; mine: string[]; theirs: string[] };

export function twoWayMerge(mine: string[], theirs: string[]): { chunks: TwoWayChunk[]; choices: number } {
  const chunks: TwoWayChunk[] = [];
  let choices = 0;
  let cursor = 0;

  for (const region of diffIndices(mine, theirs)) {
    const [mineStart, mineLength] = region.buffer1;
    if (mineStart > cursor) {
      chunks.push({ type: "same", units: mine.slice(cursor, mineStart) });
    }
    choices += 1;
    chunks.push({ type: "choice", id: choices, mine: region.buffer1Content, theirs: region.buffer2Content });
    cursor = mineStart + mineLength;
  }
  if (cursor < mine.length) {
    chunks.push({ type: "same", units: mine.slice(cursor) });
  }

  return { chunks, choices };
}
