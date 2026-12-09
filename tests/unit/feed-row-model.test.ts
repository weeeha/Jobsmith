import { describe, expect, it } from "vitest";
import { cardChips, payText, rowChips, rowFacts } from "@/lib/feed/row-model";
import { jobPosition, type FeedPage, type FeedRow } from "@/lib/feed/list";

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

  it("does not repeat a work mode the location already says", () => {
    expect(rowFacts({ location: "Remote", workMode: "remote" })).toEqual(["Remote"]);
    expect(rowFacts({ location: "Remote, Europe", workMode: "remote" })).toEqual(["Remote, Europe"]);
    expect(rowFacts({ location: "On site, Austin", workMode: "onsite" })).toEqual(["On site, Austin"]);
    // A different mode is still said.
    expect(rowFacts({ location: "Remote, Europe", workMode: "hybrid" })).toEqual(["Remote, Europe", "Hybrid"]);
  });
});

describe("payText", () => {
  const pay = (compMin: number | null, compMax: number | null, compCurrency: string | null) => payText({ compMin, compMax, compCurrency });
  it("a range, one figure, a currency or none, and nothing when no pay is stated", () => {
    expect(pay(165000, 190000, "USD")).toBe("165,000 to 190,000 USD");
    expect(pay(85000, null, "EUR")).toBe("85,000 EUR");
    expect(pay(null, 120000, null)).toBe("120,000");
    expect(pay(90000, 90000, "CAD")).toBe("90,000 CAD");
    expect(pay(null, null, "USD")).toBeNull();
  });
});

describe("cardChips", () => {
  const card = {
    fitScore: null,
    fitStatus: "none" as const,
    band: null,
    bandWords: null,
    misses: [] as FeedRow["misses"],
    state: "new" as const,
    changed: false,
    alsoOn: 0,
    attribution: null,
  };
  it("the score with its band words first, toned by band", () => {
    expect(cardChips({ ...card, fitScore: 84, fitStatus: "done", band: "good", bandWords: "Good fit" })[0]).toEqual({
      key: "fit",
      text: "84 Good fit",
      tone: "approved",
      band: "good",
    });
  });
  it("Scoring while pending, Not scored otherwise", () => {
    expect(cardChips({ ...card, fitStatus: "pending" })[0].text).toBe("Scoring");
    expect(cardChips(card)[0].text).toBe("Not scored");
  });
  it("then misses, On your board, Changed, Also on and the attribution, in that order", () => {
    const chips = cardChips({ ...card, misses: ["location"], state: "saved", changed: true, alsoOn: 2, attribution: "Remotive" });
    expect(chips.map((c) => c.text)).toEqual(["Not scored", "Misses: location", "On your board", "Changed", "Also on 2 sources", "via Remotive"]);
    expect(chips[1].tone).toBe("action");
  });
});

describe("jobPosition", () => {
  it("counts the open role's place across the groups as shown", () => {
    const groups = [{ items: [{ id: "a" }, { id: "b" }] }, { items: [{ id: "c" }] }] as unknown as FeedPage["groups"];
    expect(jobPosition({ groups, total: 9 }, "c")).toBe("Job 3 of 9");
    expect(jobPosition({ groups, total: 9 }, "zzz")).toBeNull();
    // A later page counts from its offset, not from the top of the slice.
    expect(jobPosition({ groups, total: 40, start: 20 }, "c")).toBe("Job 23 of 40");
  });
});
