import { describe, expect, it } from "vitest";
import { RUN_MESSAGES, START_MESSAGES } from "@/lib/generate/messages";

const START_CODES = [
  "ai_off", "no_resume", "no_posting", "busy", "suspended", "terms_required", "no_credits",
  "cap_task_day", "cap_day", "cap_global", "quota_storage", "not_found", "invalid",
] as const;
const RUN_CODES = ["ai_timeout", "ai_bad_output", "ai_truncated", "ai_error", "gen_no_questions", "gen_stalled"] as const;

describe("generation messages", () => {
  it("has a message for every start error and every run code", () => {
    expect(Object.keys(START_MESSAGES).sort()).toEqual([...START_CODES].sort());
    expect(Object.keys(RUN_MESSAGES).sort()).toEqual([...RUN_CODES].sort());
  });

  it("holds no exclamation mark and no em dash, and ends in a sentence", () => {
    for (const [code, text] of [...Object.entries(START_MESSAGES), ...Object.entries(RUN_MESSAGES)]) {
      expect(text).not.toMatch(/[!—]/);
      // The global pause is the spec's own words, which carry no full stop.
      if (code !== "cap_global") expect(text).toMatch(/\.$/);
    }
  });

  it("says the exact words the spec gives for a stalled run and a global pause", () => {
    expect(RUN_MESSAGES.gen_stalled).toBe("This run stopped before it finished. Try again.");
    expect(START_MESSAGES.cap_global).toBe("Writing is paused for everyone until 00:00 UTC");
  });
});
