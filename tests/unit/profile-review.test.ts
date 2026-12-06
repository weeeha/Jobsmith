import { describe, expect, it } from "vitest";
import { profileReview } from "@/lib/companies/profile";

const at = new Date("2026-11-20T12:00:00.000Z");
const none = { reviewSummaryMd: null, reviewRating: null, reviewSource: null, reviewCheckedAt: null };

describe("profileReview", () => {
  it("is null without summary text, even with a rating or source", () => {
    expect(profileReview(none)).toBeNull();
    expect(profileReview({ ...none, reviewSummaryMd: "   \n", reviewRating: 4.2, reviewSource: "A friend" })).toBeNull();
  });

  it("trims the text and source, keeps the rating and date, and turns a blank source into null", () => {
    expect(profileReview({ reviewSummaryMd: "  Kind managers.  ", reviewRating: 3.5, reviewSource: "  Two designers ", reviewCheckedAt: at })).toEqual({
      summaryMd: "Kind managers.",
      rating: 3.5,
      source: "Two designers",
      checkedAt: at,
    });
    expect(profileReview({ ...none, reviewSummaryMd: "Kind managers.", reviewSource: " " })?.source).toBeNull();
  });
});
