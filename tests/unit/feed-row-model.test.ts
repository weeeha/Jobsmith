import { describe, expect, it } from "vitest";
import { rowChips, rowFacts } from "@/lib/feed/row-model";

const base = { isNew: false, changed: false, bandWords: null, alsoOn: 0, misses: [], attribution: null };

describe("rowChips", () => {
  it("New for a new item, Changed when changed, then the band words, in that order", () => {
    expect(rowChips({ ...base, isNew: true, changed: true, bandWords: "Good fit" })).toEqual(["New", "Changed", "Good fit"]);
    expect(rowChips(base)).toEqual([]);
    expect(rowChips({ ...base, bandWords: "Weak fit" })).toEqual(["Weak fit"]);
  });

  it("'Also on 1 source' and 'Also on 2 sources'", () => {
    expect(rowChips({ ...base, alsoOn: 1 })).toEqual(["Also on 1 source"]);
    expect(rowChips({ ...base, alsoOn: 2 })).toEqual(["Also on 2 sources"]);
  });

  it("'Misses: location' and 'Misses: title, pay' for failed filters, with work mode in words", () => {
    expect(rowChips({ ...base, misses: ["location"] })).toEqual(["Misses: location"]);
    expect(rowChips({ ...base, misses: ["title", "pay"] })).toEqual(["Misses: title, pay"]);
    expect(rowChips({ ...base, misses: ["work_mode"] })).toEqual(["Misses: work mode"]);
  });

  it("attribution reads 'via Remotive' and 'via Remote OK', last", () => {
    expect(rowChips({ ...base, isNew: true, attribution: "Remotive" })).toEqual(["New", "via Remotive"]);
    expect(rowChips({ ...base, attribution: "Remote OK" })).toEqual(["via Remote OK"]);
  });
});

describe("rowFacts", () => {
  it("lists the location and the work mode in words", () => {
    expect(rowFacts({ location: "Berlin", workMode: "hybrid" })).toEqual(["Berlin", "Hybrid"]);
    expect(rowFacts({ location: null, workMode: "onsite" })).toEqual(["On-site"]);
    expect(rowFacts({ location: null, workMode: null })).toEqual([]);
  });
});
