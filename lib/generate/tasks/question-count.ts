import { parseQuestionBank } from "@/lib/prep/parse";

/**
 * How many question rows Prep's own reader finds in a document. This is the one
 * file under lib/generate that imports from lib/prep, so a document that Prep
 * could not show is judged by Prep's rules and no copy of them lives here.
 */
export function countParsedQuestions(bodyMd: string): number {
  return parseQuestionBank(bodyMd).questions.length;
}
