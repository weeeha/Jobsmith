import { describe, expect, it } from "vitest";
import {
  changedSectionLines,
  numberLines,
  numberTokens,
  sourceLines,
} from "@/lib/compare/whats-new";

const texts = (lines: { text: string }[]) => lines.map((l) => l.text);

describe("numberLines", () => {
  it("numbers: 'Headcount: 1,200' changing to 'Headcount: 1,450' gives 'Headcount: 1,200 to 1,450.'", () => {
    expect(numberLines("## Product\n\n- Headcount: 1,200\n", "## Product\n\n- Headcount: 1,450\n")).toEqual([
      { rule: "number", text: "Headcount: 1,200 to 1,450." },
    ]);
  });

  it.each([
    ["1,200", true],
    ["3.5", true],
    ["3.5M", true],
    ["12%", true],
    ["$40k", true],
    ["2024", true],
    ["1900", true],
    ["2099", true],
    ["47", false],
    ["1850", false],
    ["2100", false],
    ["12abc", false],
    ["abc12", false],
    ["12kg", false],
  ])("token %s is %s", (token, expected) => {
    expect(numberTokens(`about ${token} here`)).toEqual(expected ? [token] : []);
  });

  it("tokens are paired in order only when both sides of a changed pair hold the same count; a different count pairs nothing", () => {
    const two = numberLines("Revenue: 10% then 20%\n", "Revenue: 15% then 25%\n");
    expect(texts(two)).toEqual(["Revenue: 10% to 15%.", "Revenue: 20% to 25%."]);
    expect(numberLines("Revenue: 10%\n", "Revenue: 15% and 25%\n")).toEqual([]);
    expect(numberLines("Revenue: 10%\n", "Revenue grew\n")).toEqual([]);
  });

  it("the label is the text before a colon on that line (markdown stripped), else the section heading", () => {
    expect(texts(numberLines("- **Funding raised:** $40k\n", "- **Funding raised:** $50k\n"))).toEqual([
      "Funding raised: $40k to $50k.",
    ]);
    expect(texts(numberLines("## **Growth**\n\nSales rose 12% last year.\n", "## **Growth**\n\nSales rose 18% last year.\n"))).toEqual([
      "Growth: 12% to 18%.",
    ]);
    expect(texts(numberLines("See https://a.example/x about 12% growth\n", "See https://a.example/x about 18% growth\n"))).toEqual([
      "12% to 18%.",
    ]);
  });

  it("unchanged tokens inside a changed pair are not reported; at most 4 number lines", () => {
    expect(texts(numberLines("Stats: 10% and 20%\n", "Stats: 10% and 30%\n"))).toEqual(["Stats: 20% to 30%."]);
    const prev = ["A: 1,001", "B: 1,002", "C: 1,003", "D: 1,004", "E: 1,005", "F: 1,006"].join("\n") + "\n";
    const next = ["A: 2,001", "B: 2,002", "C: 2,003", "D: 2,004", "E: 2,005", "F: 2,006"].join("\n") + "\n";
    expect(numberLines(prev, next)).toHaveLength(4);
  });

  it("identical text and whitespace-only changes give no lines", () => {
    expect(numberLines("Headcount: 1,200\n", "Headcount: 1,200\n")).toEqual([]);
    expect(numberLines("Headcount: 1,200\n", "Headcount:   1,200\n")).toEqual([]);
  });
});

describe("sourceLines", () => {
  it("sources: new http and https hosts give '3 new sources: example.com, example.org, example.net.'; one gives '1 new source: example.com.'; www. is dropped; mailto and other schemes are ignored; hosts already in the old text are not new", () => {
    const next =
      "[a](https://www.example.com/a) http://example.org/b https://example.net/c mailto:x@mail.example ftp://ftp.example/z https://old.example/q\n";
    expect(sourceLines("https://old.example/p\n", next)).toEqual([
      { rule: "sources", text: "3 new sources: example.com, example.org, example.net." },
    ]);
    expect(sourceLines("", "see https://Example.com/path.\n")).toEqual([
      { rule: "sources", text: "1 new source: example.com." },
    ]);
    expect(sourceLines("https://example.com/a\n", "https://www.example.com/b\n")).toEqual([]);
  });

  it("long host lists show the first five and a count of the rest", () => {
    const hosts = Array.from({ length: 8 }, (_, i) => `h${i}.example`);
    const out = sourceLines("", hosts.map((h) => `https://${h}/`).join("\n"));
    expect(out[0].text).toBe("8 new sources: h0.example, h1.example, h2.example, h3.example, h4.example and 3 more.");
  });
});

describe("changedSectionLines", () => {
  const prev = "## Product\n\nOne two three.\n\n## Team\n\nalpha beta gamma delta\n";
  const next = "## Product\n\nOne two three four five six.\n\n## Team\n\nalpha beta\n";

  it("changed sections: 'Product: 48 words added, 12 removed.' largest total first, new and removed sections excluded", () => {
    expect(texts(changedSectionLines(prev, next, new Set()))).toEqual([
      "Product: 3 words added.",
      "Team: 2 words removed.",
    ]);
    const big = "## Product\n\n" + Array.from({ length: 48 }, (_, i) => `w${i}`).join(" ") + "\n";
    const out = changedSectionLines("## Product\n\n" + Array.from({ length: 12 }, (_, i) => `x${i}`).join(" ") + "\n", big, new Set());
    expect(out[0].text).toBe("Product: 48 words added, 12 removed.");
    expect(texts(changedSectionLines(prev, next, new Set(["product"])))).toEqual(["Team: 2 words removed."]);
  });

  it("rows with no words changed give no line", () => {
    expect(changedSectionLines("## A\n\nsame text\n", "## A\n\nsame  text\n", new Set())).toEqual([]);
  });

  it("text before the first heading is reported as 'Opening'", () => {
    expect(texts(changedSectionLines("intro\n\n## A\n", "intro more words\n\n## A\n", new Set()))).toEqual([
      "Opening: 2 words added.",
    ]);
  });
});
