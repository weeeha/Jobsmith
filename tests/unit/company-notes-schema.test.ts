import { describe, expect, it } from "vitest";
import { companyNotesSchema, NOTES_MAX } from "@/lib/companies/edit";

describe("companyNotesSchema", () => {
  it("keeps the notes as written, line breaks and all", () => {
    expect(companyNotesSchema.parse("Met the design lead.\n\n- Follow up in January ")).toBe("Met the design lead.\n\n- Follow up in January ");
  });

  it("turns blank text into no notes", () => {
    expect(companyNotesSchema.parse("")).toBeNull();
    expect(companyNotesSchema.parse("  \n\t ")).toBeNull();
  });

  it("takes the longest allowed text and refuses one character more, in words", () => {
    expect(companyNotesSchema.safeParse("a".repeat(NOTES_MAX)).success).toBe(true);
    const tooLong = companyNotesSchema.safeParse("a".repeat(NOTES_MAX + 1));
    expect(tooLong.success).toBe(false);
    expect(tooLong.error?.issues[0]?.message).toBe("Use 50,000 characters or fewer.");
  });
});
