import { describe, expect, it } from "vitest";
import { proposeMark } from "@/lib/debrief/marks-map";
import type { AskOutcome, MarkLevel } from "@/lib/debrief/values";

type Cell = [AskOutcome, MarkLevel | null, MarkLevel | null];
const cells: Cell[] = [
  ["held", null, "okay"], ["held", "shaky", "okay"], ["held", "okay", "solid"], ["held", "solid", null],
  ["wobbled", null, "shaky"], ["wobbled", "shaky", null], ["wobbled", "okay", null], ["wobbled", "solid", "okay"],
  ["missed", null, "shaky"], ["missed", "shaky", null], ["missed", "okay", "shaky"], ["missed", "solid", "shaky"],
  ["unclear", null, null], ["unclear", "shaky", null], ["unclear", "okay", null], ["unclear", "solid", null],
];

describe("proposeMark", () => {
  it.each(cells)("%s from %s gives %s", (went, current, expected) => {
    expect(proposeMark(went, current)).toBe(expected);
  });
});
