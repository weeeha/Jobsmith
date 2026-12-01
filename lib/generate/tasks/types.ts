import type { ArtifactKind } from "@/lib/artifacts/kinds";
import type { GenWarning, WriteTask } from "@/lib/generate/values";

// One write task: how its prompt is built, what a valid reply looks like and
// where the result is stored. Validators return warnings for what a person can
// fix by reading (the document is still written) and an error only for a reply
// that is not the document asked for.
export type TaskSpec<I> = {
  task: WriteTask;
  artifactKind: ArtifactKind;
  artifactKey(inputs: I): string;
  instructions: string;
  buildPrompt(inputs: I): string;
  maxOutputTokens: number;
  timeoutMs: number;
  validate(
    text: string,
    inputs: I,
  ): { warnings: GenWarning[]; error: "ai_bad_output" | "gen_no_questions" | null };
};

export function countWords(text: string): number {
  const words = text.trim().split(/\s+/);
  return words.length === 1 && words[0] === "" ? 0 : words.length;
}
