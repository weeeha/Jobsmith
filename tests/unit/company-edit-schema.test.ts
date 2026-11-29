import { describe, expect, it } from "vitest";
import { updateCompanySchema } from "@/lib/companies/edit";

function firstCompanyMessage(input: unknown): string {
  const result = updateCompanySchema.safeParse(input);
  if (result.success) throw new Error("expected validation to fail");
  return result.error.issues[0]!.message;
}

describe("updateCompanySchema plain messages", () => {
  it("gives a plain message for a blank website", () => {
    expect(firstCompanyMessage({ domain: "" })).toBe("Enter a website.");
  });

  it("gives a plain message for a bad careers link", () => {
    expect(firstCompanyMessage({ careersUrl: "not a url" })).toBe(
      "Enter a link that starts with http or https.",
    );
  });

  it("gives a plain message for a blank size", () => {
    expect(firstCompanyMessage({ size: "" })).toBe("Enter a company size.");
  });

  it("gives a plain message for a blank industry", () => {
    expect(firstCompanyMessage({ industry: "" })).toBe("Enter an industry.");
  });

  it("gives a plain message for a blank headquarters", () => {
    expect(firstCompanyMessage({ hq: "" })).toBe("Enter a headquarters location.");
  });

  it("still allows clearing every field with null", () => {
    expect(
      updateCompanySchema.safeParse({
        domain: null,
        careersUrl: null,
        size: null,
        industry: null,
        hq: null,
        notesMd: null,
      }).success,
    ).toBe(true);
  });
});

describe("updateCompanySchema name and link fields", () => {
  it("a blank name is refused with a plain message; name cannot be cleared with null", () => {
    expect(firstCompanyMessage({ name: "  " })).toBe("Enter a company name.");
    expect(updateCompanySchema.safeParse({ name: null }).success).toBe(false);
  });

  it("ats kind and region accept their lists only; ats org may be cleared", () => {
    expect(updateCompanySchema.safeParse({ atsKind: "greenhouse", atsOrg: "northwind", atsRegion: "eu" }).success).toBe(true);
    expect(updateCompanySchema.safeParse({ atsKind: null, atsOrg: null }).success).toBe(true);
    expect(updateCompanySchema.safeParse({ atsKind: "workday" }).success).toBe(false);
    expect(updateCompanySchema.safeParse({ atsRegion: "apac" }).success).toBe(false);
    expect(updateCompanySchema.safeParse({ atsRegion: null }).success).toBe(false);
  });
});
