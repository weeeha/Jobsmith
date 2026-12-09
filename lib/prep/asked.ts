import type { Scoped } from "@/lib/db/scoped";
import { type Result, ok, fail } from "@/lib/result";
import type { AskOutcome } from "@/lib/debrief/values";

export type AskedInput = {
  opportunityId: string;
  stageId: string | null;
  debriefId: string;
  suggestionId: string;
  questionKey: string;
  askedText: string;
  outcome: AskOutcome;
  askedAt: Date;
};

// The only writer of asked_question. A round is the stage, so a row without
// one has nothing to be unique within and would duplicate on every call.
export async function upsertAsked(tx: Scoped, input: AskedInput): Promise<Result<null, "invalid">> {
  if (input.stageId === null) return fail("invalid", "An asked question needs a round.");
  await tx.askedQuestion.upsert({
    opportunityId: input.opportunityId,
    stageId: input.stageId,
    debriefId: input.debriefId,
    suggestionId: input.suggestionId,
    questionKey: input.questionKey,
    askedText: input.askedText,
    outcome: input.outcome,
    askedAt: input.askedAt,
  });
  return ok(null);
}
