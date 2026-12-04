import { questionKey } from "@/lib/prep/question-key";
import type { SpeakItemKind } from "@/lib/db/schema/speak";

export type SpeakKind = SpeakItemKind;

/**
 * The key a check belongs to: the kind plus the normalised text (a fix's
 * clean version), so a light edit keeps the check and a reworded line starts
 * unchecked.
 */
export function speakItemKey(kind: SpeakKind | "sentence", text: string): string {
  return `${kind}:${questionKey(text)}`;
}

/** A long answer is checked against its question. */
export function longAnswerKey(questionKeyValue: string): string {
  return `long:${questionKeyValue}`;
}

export const SPEAK_CHECK_KEY = /^(word|phrase|fix|sentence|long):[0-9a-f]{16}$/;
