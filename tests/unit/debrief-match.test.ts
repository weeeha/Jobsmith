import { describe, expect, it } from "vitest";
import { questionKeyOf } from "@/lib/debrief/keys";
import { STOP_WORDS, dice, matchAsk, type MatchCandidate } from "@/lib/debrief/match";

const bank = (text: string, n: number): MatchCandidate => ({
  questionKey: questionKeyOf(text),
  text,
  source: "bank",
  artifactKey: "questions-recruiter-screen",
  number: n,
  section: null,
  bankTitle: "Questions for Recruiter screen",
  stageId: null,
});
const library = (text: string): MatchCandidate => ({
  questionKey: questionKeyOf(text),
  text,
  source: "library",
  artifactKey: null,
  number: null,
  section: null,
  bankTitle: null,
  stageId: null,
});

describe("matchAsk", () => {
  it("equal normalized text is similarity 1 and the same key", () => {
    const r = matchAsk("How do you decide what NOT to build?!", [bank("How do you decide what not to build", 12)]);
    expect(r.similarity).toBe(1);
    expect(r.candidate?.number).toBe(12);
    expect(r.lowMatch).toBe(false);
    expect(r.questionKey).toBe(questionKeyOf("How do you decide what not to build"));
  });

  it("0.857 is a match, 0.5 a low match, 0.2857 no match but offered", () => {
    const a = "How do you prioritize competing requests from stakeholders";
    const strong = matchAsk(a, [bank("How do you prioritize requests from stakeholders", 1)]);
    expect(strong.candidate).not.toBeNull();
    expect(strong.similarity).toBeCloseTo(0.857, 3);
    expect(strong.lowMatch).toBe(false);
    const low = matchAsk(a, [bank("How do you prioritize competing stakeholder asks", 2)]);
    expect(low.similarity).toBeCloseTo(0.5, 5);
    expect(low.candidate?.number).toBe(2);
    expect(low.lowMatch).toBe(true);
    const none = matchAsk(a, [bank("How do you handle competing deadlines", 3)]);
    expect(none.candidate).toBeNull();
    expect(none.similarity).toBeCloseTo(0.2857, 4);
    expect(none.questionKey).toBe(questionKeyOf(a));
    expect(none.candidates).toHaveLength(1);
  });

  it("a model match key naming a candidate is used, low_match under 0.3", () => {
    const a = "How do you handle disagreement with engineering";
    const far = bank("Tell me about a launch you regret", 4);
    const near = bank("How do you handle disagreement with engineers", 5);
    const used = matchAsk(a, [near, far], far.questionKey);
    expect(used.candidate?.number).toBe(4);
    expect(used.questionKey).toBe(far.questionKey);
    expect(used.lowMatch).toBe(true);
    const good = matchAsk(a, [near, far], near.questionKey);
    expect(good.candidate?.number).toBe(5);
    expect(good.lowMatch).toBe(false);
  });

  it("a model match key naming no candidate is ignored", () => {
    const a = "How do you decide what not to build";
    const r = matchAsk(a, [bank("How do you decide what not to build", 1)], "deadbeef00000000");
    expect(r.candidate?.number).toBe(1);
    expect(r.similarity).toBe(1);
  });

  it("an ask matching no bank question has a null candidate, so no mark can be built for it", () => {
    const r = matchAsk("Why did you leave your last job", [bank("How do you decide what not to build", 1)]);
    expect(r.candidate).toBeNull();
    expect(r.questionKey).toBe(questionKeyOf("Why did you leave your last job"));
    expect(matchAsk("Why did you leave your last job", []).candidate).toBeNull();
  });

  it("candidates: at most three above 0.25, best first, bank before library on ties", () => {
    const a = "alpha beta gamma delta";
    const pool = [
      library("alpha beta gamma delta"),
      bank("alpha beta gamma delta", 1),
      bank("alpha beta gamma", 2),
      bank("alpha beta", 3),
      bank("alpha zeta eta theta iota kappa", 4),
      bank("unrelated words entirely", 5),
    ];
    const r = matchAsk(a, pool);
    expect(r.candidates).toHaveLength(3);
    expect(r.candidates.map((c) => c.candidate.source)).toEqual(["bank", "library", "bank"]);
    expect(r.candidates[0].candidate.number).toBe(1);
    expect(r.candidates[2].candidate.number).toBe(2);
    expect(r.candidates.map((c) => c.similarity)).toEqual([...r.candidates.map((c) => c.similarity)].sort((x, y) => y - x));
    expect(r.candidate?.source).toBe("bank");
  });

  it("drops stop words; two texts with no words left score 0", () => {
    expect(STOP_WORDS).toContain("about");
    expect(dice("What is it?", "Who are you")).toBe(0);
    expect(dice("the roadmap", "a roadmap")).toBe(1);
    const r = matchAsk("What is it", [bank("Who are you", 1)]);
    expect(r.similarity).toBe(0);
    expect(r.candidate).toBeNull();
  });
});
