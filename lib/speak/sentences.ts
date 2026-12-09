import { toSpokenText } from "@/lib/tts/spoken";

const WORDS_PER_MINUTE = 150;
const STEP_SECONDS = 15;

// A sentence ends at . ! or ? followed by a space and a capital or a digit,
// so "e.g. the" stays together.
const SENTENCE_END = /(?<=[.!?])\s+(?=[\p{Lu}\p{N}"“])/u;

/** One line of a Say block at a time, then sentence by sentence. Markdown is read the way the player reads it. */
export function splitSentences(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => toSpokenText(line))
    .filter((line) => line !== "")
    .flatMap((line) => line.split(SENTENCE_END))
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

export function countWords(text: string): number {
  const words = toSpokenText(text).split(/\s+/).filter((w) => w !== "");
  return words.length;
}

/** Target time for a long answer: 150 words a minute, rounded up to 15 seconds, at least 15. */
export function targetSeconds(words: number): number {
  const seconds = (words / WORDS_PER_MINUTE) * 60;
  return Math.max(STEP_SECONDS, Math.ceil(seconds / STEP_SECONDS) * STEP_SECONDS);
}

export function formatTarget(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
