import { describe, expect, it } from "vitest";
import { UPLOAD_MESSAGES } from "@/lib/onboarding/messages";
import { UPLOAD_CODES } from "@/lib/onboarding/values";

describe("UPLOAD_MESSAGES", () => {
  it("has the exact sentence for a PDF with no text", () => {
    expect(UPLOAD_MESSAGES.upload_no_text).toBe("This PDF has no text we can read. Paste your resume instead.");
  });

  it("has one plain sentence per code, with no exclamation mark or em dash", () => {
    expect(Object.keys(UPLOAD_MESSAGES).sort()).toEqual([...UPLOAD_CODES].sort());
    for (const code of UPLOAD_CODES) {
      const message = UPLOAD_MESSAGES[code];
      expect(message.length).toBeGreaterThan(10);
      expect(message).not.toMatch(/[!—]/);
      expect(message).toMatch(/[Pp]aste your resume instead\.$/);
    }
  });
});
