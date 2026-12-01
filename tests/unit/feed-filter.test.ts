import { describe, expect, it } from "vitest";
import { itemFilter, type ItemFacts } from "@/lib/feed/filter";
import { DEFAULT_PREFERENCES, type Preferences } from "@/lib/preferences/schema";

const facts: ItemFacts = {
  roleTitle: "Senior Product Designer",
  location: "Rotterdam, Netherlands",
  workMode: "hybrid",
  compMin: null,
  compMax: null,
  compCurrency: null,
};
const prefs = (over: Partial<Preferences>): Preferences => ({ ...DEFAULT_PREFERENCES, ...over });

describe("itemFilter", () => {
  it("passes with no preferences set", () => {
    expect(itemFilter(facts, DEFAULT_PREFERENCES)).toEqual({ pass: true, failed: [] });
  });

  it("returns the failed filter names for storage", () => {
    expect(itemFilter(facts, prefs({ titles: ["UX Lead"], locations: ["Berlin"] }))).toEqual({ pass: false, failed: ["title", "location"] });
  });

  it("treats a missing location as not checked and passes", () => {
    expect(itemFilter({ ...facts, location: null }, prefs({ locations: ["Berlin"] }))).toEqual({ pass: true, failed: [] });
  });

  it("fails an excluded title", () => {
    expect(itemFilter({ ...facts, roleTitle: "Junior Product Designer" }, prefs({ titlesExclude: ["junior"] }))).toEqual({
      pass: false,
      failed: ["title"],
    });
  });
});
