import { describe, expect, it } from "vitest";
import { formatTarget, splitSentences, targetSeconds } from "@/lib/speak/sentences";
import { safeFrom } from "@/lib/speak/from";
import { speakHref, speakSearchPages, SPEAK_PAGES } from "@/lib/speak/pages";

describe("splitSentences", () => {
  it("splits on line breaks and on sentence ends before a capital or digit", () => {
    expect(splitSentences("I lead design. We shipped 3 tools!\nThen 2 more followed? Yes.")).toEqual([
      "I lead design.",
      "We shipped 3 tools!",
      "Then 2 more followed?",
      "Yes.",
    ]);
  });

  it("keeps e.g. the together and drops empty lines and markdown", () => {
    expect(splitSentences("Small things, e.g. the grid view.\n\n- **Bold** start")).toEqual(["Small things, e.g. the grid view.", "Bold start."]);
  });
});

describe("targetSeconds", () => {
  it("reads 150 words a minute and rounds up to 15 seconds", () => {
    expect(targetSeconds(150)).toBe(60);
    expect(targetSeconds(160)).toBe(75);
    expect(targetSeconds(0)).toBe(15);
    expect(formatTarget(90)).toBe("1:30");
    expect(formatTarget(45)).toBe("0:45");
  });
});

describe("safeFrom", () => {
  it("accepts a same-origin path outside the module and refuses the rest", () => {
    expect(safeFrom("/jobs/a?tab=prep")).toBe("/jobs/a?tab=prep");
    expect(safeFrom("//evil.example")).toBe("/library");
    expect(safeFrom("https://evil.example/x")).toBe("/library");
    expect(safeFrom("/speak/words")).toBe("/library");
    expect(safeFrom("/speak")).toBe("/library");
    expect(safeFrom("/\\evil.example")).toBe("/library");
    expect(safeFrom(undefined)).toBe("/library");
    expect(safeFrom(["/board"])).toBe("/library");
  });

  it("rejects control characters and /speak spelled another way", () => {
    expect(safeFrom("/\t/evil.example")).toBe("/library");
    expect(safeFrom("/\n/evil.example")).toBe("/library");
    expect(safeFrom("/\r/evil.example")).toBe("/library");
    expect(safeFrom("/ /evil.example")).toBe("/library");
    expect(safeFrom("/speak#x")).toBe("/library");
    expect(safeFrom("/./speak")).toBe("/library");
    expect(safeFrom("/jobs/../speak/words")).toBe("/library");
    expect(safeFrom("/jobs/a?tab=prep#notes")).toBe("/jobs/a?tab=prep#notes");
  });
});

describe("speakHref", () => {
  it("builds module addresses that carry from", () => {
    expect(SPEAK_PAGES.map((p) => p.id)).toEqual(["listen", "words", "phrases", "fixes", "sentences", "long"]);
    expect(speakHref(null, null)).toBe("/speak");
    expect(speakHref("words", "/jobs/a?tab=prep")).toBe("/speak/words?from=%2Fjobs%2Fa%3Ftab%3Dprep");
    expect(speakHref("words", "/library", { view: "one", i: "4" })).toBe("/speak/words?from=%2Flibrary&view=one&i=4");
  });
});

describe("speakSearchPages", () => {
  it("lists Start and the six pages, each opening from Library", () => {
    const pages = speakSearchPages();
    expect(pages.map((p) => p.label)).toEqual([
      "Say it out loud",
      "Listen, Say it out loud",
      "Words, Say it out loud",
      "Phrases, Say it out loud",
      "Fixes, Say it out loud",
      "Sentences, Say it out loud",
      "Long answers, Say it out loud",
    ]);
    expect(pages[2].href).toBe("/speak/words?from=%2Flibrary");
    expect(new Set(pages.map((p) => p.id)).size).toBe(7);
  });
});
