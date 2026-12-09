import { questionKeyOf } from "@/lib/debrief/keys";

export type MatchCandidate = {
  questionKey: string;
  text: string;
  source: "bank" | "library";
  artifactKey: string | null;
  number: number | null;
  section: string | null;
  bankTitle: string | null;
  stageId: string | null;
};

export type MatchResult = {
  questionKey: string;
  candidate: MatchCandidate | null;
  similarity: number;
  lowMatch: boolean;
  candidates: { candidate: MatchCandidate; similarity: number }[];
};

export const MATCH_STRONG = 0.75;
export const MATCH_WEAK = 0.45;
export const MATCH_OFFER_MIN = 0.25;
export const MODEL_LOW_MATCH_BELOW = 0.3;
export const LIBRARY_APPEND_MIN = 0.6;

const OFFER_LIMIT = 3;

export const STOP_WORDS: readonly string[] = (
  "a an and are as at be by can do does for from had has have how i in is it its me my of on or our so than that " +
  "the their them then there these they this to was we were what when where which who why will with would you your about"
).split(" ");

const STOP_SET = new Set(STOP_WORDS);

function wordSet(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w !== "" && !STOP_SET.has(w));
  return new Set(words);
}

// Dice coefficient over the sets of non-stop words; two texts with no words
// left share nothing, so they score 0 rather than 1.
export function dice(a: string, b: string): number {
  const x = wordSet(a);
  const y = wordSet(b);
  if (x.size === 0 || y.size === 0) return 0;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared += 1;
  return (2 * shared) / (x.size + y.size);
}

export function matchAsk(
  askText: string,
  candidates: MatchCandidate[],
  modelMatchKey?: string | null,
): MatchResult {
  const scored = candidates
    .map((candidate, index) => ({ candidate, similarity: dice(askText, candidate.text), index }))
    .sort((p, q) => {
      if (q.similarity !== p.similarity) return q.similarity - p.similarity;
      const bankFirst = Number(q.candidate.source === "bank") - Number(p.candidate.source === "bank");
      return bankFirst !== 0 ? bankFirst : p.index - q.index;
    });
  const offered = scored
    .filter((s) => s.similarity > MATCH_OFFER_MIN)
    .slice(0, OFFER_LIMIT)
    .map(({ candidate, similarity }) => ({ candidate, similarity }));

  const fromModel = modelMatchKey ? scored.find((s) => s.candidate.questionKey === modelMatchKey) : undefined;
  if (fromModel) {
    return {
      questionKey: fromModel.candidate.questionKey,
      candidate: fromModel.candidate,
      similarity: fromModel.similarity,
      lowMatch: fromModel.similarity < MODEL_LOW_MATCH_BELOW,
      candidates: offered,
    };
  }

  const best = scored[0];
  if (best && best.similarity >= MATCH_WEAK) {
    return {
      questionKey: best.candidate.questionKey,
      candidate: best.candidate,
      similarity: best.similarity,
      lowMatch: best.similarity < MATCH_STRONG,
      candidates: offered,
    };
  }
  return {
    questionKey: questionKeyOf(askText),
    candidate: null,
    similarity: best?.similarity ?? 0,
    lowMatch: false,
    candidates: offered,
  };
}
