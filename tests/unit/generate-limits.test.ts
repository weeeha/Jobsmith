import { describe, expect, it } from "vitest";
import { clipChars, INPUT_LIMITS } from "@/lib/generate/limits";
import {
  ARTIFACT_KEYS,
  GENERATION_POLL_MAX,
  GENERATION_POLL_MS,
  MAX_RUNNING_PER_USER,
  NOTE_MAX,
  STALE_RUN_MS,
  questionBankKey,
  stageLabelSlug,
} from "@/lib/generate/values";
import { FIT_POLL_MS } from "@/lib/fit/card";
import { KEY_PATTERN } from "@/lib/bridge/wire";

describe("limits and constants", () => {
  it("clips to the maximum", () => {
    expect(clipChars("abcdef", 3)).toBe("abc");
    expect(clipChars("abc", 3)).toBe("abc");
  });

  it("holds the limits the spec lists", () => {
    expect(INPUT_LIMITS).toEqual({ posting: 12_000, resume: 16_000, companyNotes: 2_000, research: 12_000, fitBrief: 8_000, note: 500 });
    expect(NOTE_MAX).toBe(500);
    expect([MAX_RUNNING_PER_USER, STALE_RUN_MS, GENERATION_POLL_MAX]).toEqual([2, 360_000, 110]);
    expect(ARTIFACT_KEYS).toEqual({ fit_brief: "fit-brief", tailored_cv: "cv", cover_letter: "cover-letter" });
  });

  it("polls at the same rhythm as fit scoring", () => {
    expect(GENERATION_POLL_MS).toBe(FIT_POLL_MS);
  });
});

describe("stageLabelSlug", () => {
  it("lower-cases and joins words with single hyphens", () => {
    expect(stageLabelSlug("Portfolio review, round 2!")).toBe("portfolio-review-round-2");
    expect(questionBankKey("Portfolio review")).toBe("questions-portfolio-review");
  });

  it("keeps a 200 character label inside the key pattern", () => {
    const key = questionBankKey(`${"Design critique ".repeat(20)}`);
    expect(KEY_PATTERN.test(key)).toBe(true);
    expect(key.length).toBeLessThanOrEqual(100);
    expect(key.endsWith("-")).toBe(false);
  });

  it("falls back to a fixed word when nothing usable is left", () => {
    expect(questionBankKey("!!!")).toBe("questions-stage");
  });
});
