import { describe, expect, it } from "vitest";
import { DEBRIEF_FALLBACK_MESSAGE, debriefMessageFor, type DebriefCode } from "@/lib/debrief/messages";
import { DEBRIEF_COPY } from "@/lib/debrief/copy";
import { APPLY_ERRORS } from "@/lib/debrief/values";

// Every code the Result unions of save, review, apply and delete return, the
// apply_error codes and stage_required. Typed so a code dropped from the
// message table fails to compile.
const CODES: Record<DebriefCode, true> = {
  not_found: true,
  suggestion_gone: true,
  not_debrief: true,
  artifact_not_found: true,
  stage_not_found: true,
  stage_not_allowed: true,
  stage_required: true,
  empty: true,
  too_large: true,
  invalid: true,
  already_applied: true,
  stage_gone: true,
  closed: true,
  bank_gone: true,
};

function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (typeof value === "function") {
    // Counted strings: try one and many.
    for (const n of [1, 6]) out.push(String((value as (...a: unknown[]) => unknown)(...Array(3).fill(n))));
  } else if (value && typeof value === "object") for (const v of Object.values(value)) strings(v, out);
  return out;
}

describe("debriefMessageFor", () => {
  it("covers every code; no message has an exclamation mark or an em dash", () => {
    for (const code of Object.keys(CODES)) {
      const message = debriefMessageFor(code);
      expect(message, code).not.toBe(DEBRIEF_FALLBACK_MESSAGE);
      expect(message.length, code).toBeGreaterThan(0);
      expect(message, code).not.toMatch(/!|—/);
    }
    expect(debriefMessageFor("never_heard_of_it")).toBe(DEBRIEF_FALLBACK_MESSAGE);
    expect(debriefMessageFor("toString")).toBe(DEBRIEF_FALLBACK_MESSAGE);
  });

  it("has a message for each apply_error code", () => {
    for (const code of APPLY_ERRORS) expect(debriefMessageFor(code)).not.toBe(DEBRIEF_FALLBACK_MESSAGE);
  });
});

describe("DEBRIEF_COPY", () => {
  it("has no exclamation mark or em dash, and says 'Apply 1 change' and 'Apply 6 changes'", () => {
    for (const text of strings(DEBRIEF_COPY)) expect(text).not.toMatch(/!|—/);
    expect(DEBRIEF_COPY.review.applyLabel(1)).toBe("Apply 1 change");
    expect(DEBRIEF_COPY.review.applyLabel(6)).toBe("Apply 6 changes");
  });

  it("holds no Undo label", () => {
    expect(JSON.stringify(strings(DEBRIEF_COPY))).not.toMatch(/Undo/);
  });

  it("builds the skipped toast and singular forms from the Contract", () => {
    expect(DEBRIEF_COPY.review.skippedToast(4, 2, DEBRIEF_COPY.review.skipReasons.stage_gone)).toBe(
      "Applied 4 changes. Skipped 2: the stage was removed.",
    );
    expect(DEBRIEF_COPY.home.suggestionsMeta(1)).toBe("1 suggestion");
    expect(DEBRIEF_COPY.home.missedLine(1)).toBe("1 question missed last round");
    expect(DEBRIEF_COPY.hub.askedElsewhere(1)).toBe("Asked at 1 other company");
    expect(DEBRIEF_COPY.hub.askedElsewhere(3)).toBe("Asked at 3 other companies");
  });
});
