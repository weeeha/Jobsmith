import { describe, expect, it } from "vitest";
import {
  METERED_TASKS,
  TASK_COSTS,
  TASK_DAILY_CAPS,
  costOf,
} from "@/lib/credits/costs";

describe("costOf", () => {
  it("prices every task as the table says", () => {
    expect(costOf("fit_brief")).toBe(4);
    expect(costOf("tailored_cv")).toBe(6);
    expect(costOf("cover_letter")).toBe(3);
    expect(costOf("question_bank")).toBe(12);
    expect(costOf("extract_resume")).toBe(3);
    expect(costOf("extract_posting")).toBe(1);
    expect(costOf("score_fit")).toBe(1);
    expect(TASK_COSTS).toEqual({
      extract_posting: 1,
      score_fit: 1,
      extract_resume: 3,
      fit_brief: 4,
      cover_letter: 3,
      tailored_cv: 6,
      question_bank: 12,
      chat: 1,
    });
  });

  it("rounds tts up by the character count", () => {
    expect(costOf("tts", 1000)).toBe(3);
    expect(costOf("tts", 1001)).toBe(4);
    expect(costOf("tts", 31_000)).toBe(93);
    expect(costOf("tts", 0)).toBe(0);
  });

  it("throws for tts without a character count", () => {
    expect(() => costOf("tts")).toThrow();
  });

  it("keeps the daily caps and the nine task names", () => {
    expect(METERED_TASKS).toHaveLength(9);
    expect(TASK_DAILY_CAPS).toEqual({
      extract_posting: 60,
      score_fit: 60,
      extract_resume: 5,
      fit_brief: 20,
      cover_letter: 15,
      tailored_cv: 15,
      question_bank: 8,
      tts: 120_000,
      chat: 100,
    });
  });
});
