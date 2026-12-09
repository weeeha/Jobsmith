import { describe, expect, it } from "vitest";
import {
  askedPayloadSchema,
  followUpPayloadSchema,
  libraryPayloadSchema,
  outcomePayloadSchema,
  parsePayload,
  pipelinePayloadSchema,
} from "@/lib/debrief/payload";

const asked = {
  v: 1,
  askedText: "How do you decide what not to build?",
  outcome: "held",
  reason: "Built on it.",
  match: { questionKey: "0123456789abcdef", artifactKey: "answers", number: 3, questionText: "What not to build?", similarity: 0.8 },
  candidates: [{ questionKey: "0123456789abcdef", questionText: "What not to build?", number: 3, similarity: 0.8 }],
  markTo: "okay",
  newQuestion: null,
};
const library = { v: 1, mode: "create", itemId: null, kind: "story", title: "Retail rebuild", bodyMd: "We cut scope.", questionKey: null, tags: [] };
const followUp = { v: 1, text: "Send the case study", dueOn: "2026-11-10" };
const outcome = { v: 1, rating: 4, summaryMd: "Went well." };
const pipeline = { v: 1, action: "move", kind: "hiring_manager", reason: null };

const cases = [
  ["asked", askedPayloadSchema, asked, { outcome: "bad" }],
  ["library", libraryPayloadSchema, library, { kind: "fact" }],
  ["follow_up", followUpPayloadSchema, followUp, { dueOn: "10 Nov" }],
  ["outcome", outcomePayloadSchema, outcome, { rating: 9 }],
  ["pipeline", pipelinePayloadSchema, pipeline, { action: "stay" }],
] as const;

describe("debrief payload schemas", () => {
  it.each(cases)("%s accepts its example and strips unknown keys", (_kind, schema, example) => {
    const parsed = schema.parse({ ...example, extra: "x" });
    expect(parsed).toEqual(example);
  });

  it.each(cases)("%s rejects v 2", (_kind, schema, example) => {
    expect(schema.safeParse({ ...example, v: 2 }).success).toBe(false);
  });

  it.each(cases)("%s rejects a value outside its list", (_kind, schema, example, bad) => {
    expect(schema.safeParse({ ...example, ...bad }).success).toBe(false);
  });

  it("asked rejects an unknown outcome and a 301-character askedText", () => {
    expect(askedPayloadSchema.safeParse({ ...asked, outcome: "aced" }).success).toBe(false);
    expect(askedPayloadSchema.safeParse({ ...asked, askedText: "q".repeat(300) }).success).toBe(true);
    expect(askedPayloadSchema.safeParse({ ...asked, askedText: "q".repeat(301) }).success).toBe(false);
  });

  it("asked takes a null match and a new question", () => {
    const withNew = { ...asked, match: null, candidates: [], markTo: null, newQuestion: { question: "Why us?", spine: null, say: "Because.", bankKey: "asked-questions" } };
    expect(askedPayloadSchema.parse(withNew)).toEqual(withNew);
  });

  it("parsePayload picks the schema by kind and returns a plain failure", () => {
    expect(parsePayload("follow_up", followUp)).toEqual({ ok: true, data: followUp });
    const bad = parsePayload("outcome", { ...outcome, v: 2 });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.code).toBe("invalid");
  });
});
