import type { CarryChunk, Choices } from "./choices";

export type PreviewPart = { text: string; open: boolean };

// The merged document as parts, for the read-only preview. A conflict with no
// choice yet shows the person's own text and is marked open; every other
// chunk shows what Save would write. Joining the parts gives the same text
// as `applyChoices` once nothing is open, apart from the trailing newline.
export function previewParts(chunks: CarryChunk[], choices: Choices): PreviewPart[] {
  return chunks.map((chunk) => {
    if (chunk.type === "ok" || chunk.type === "same") return { text: chunk.units.join(""), open: false };
    const picked = choices[chunk.id];
    if (picked === undefined) {
      return chunk.type === "choice"
        ? { text: chunk.theirs.join(""), open: false }
        : { text: chunk.mine.join(""), open: true };
    }
    if (picked === "mine") return { text: chunk.mine.join(""), open: false };
    if (picked === "theirs") return { text: chunk.theirs.join(""), open: false };
    const write = picked.write;
    return { text: write.length === 0 || write.endsWith("\n") ? write : `${write}\n`, open: false };
  });
}
