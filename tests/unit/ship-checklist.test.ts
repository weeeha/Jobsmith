import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { findMarkers, trackedTextFiles } from "../../scripts/pending-markers.mjs";

const doc = readFileSync(path.join(__dirname, "../../docs/ship-1-0.md"), "utf8");

describe("findMarkers", () => {
  it("returns each placeholder once per file", () => {
    expect(findMarkers({ "a.md": "PROJECT_EMAIL_NOT_SET and PROJECT_EMAIL_NOT_SET", "b.md": "x CLA_LICENSEE_NOT_SET", "c.md": "none" })).toEqual({
      PROJECT_EMAIL_NOT_SET: ["a.md"],
      CLA_LICENSEE_NOT_SET: ["b.md"],
    });
  });
});

describe("docs/ship-1-0.md", () => {
  it("names every owner placeholder still in the tracked files", () => {
    const markers = Object.keys(findMarkers(trackedTextFiles()));
    for (const marker of markers) expect(doc, `${marker} is on the ship checklist`).toContain(marker);
  });

  it("lists the one-time checks of the plan", () => {
    for (const s of ["CLA flow from a second account", "Private security report", "VoiceOver", "Perf and accessibility jobs on `main`", "Clean-machine install"]) {
      expect(doc, s).toContain(s);
    }
  });

  it("leaves the tag to the owner", () => {
    expect(doc).toContain("git tag -s v1.0.0");
    expect(doc).toMatch(/Nothing in this repository tags, publishes, changes visibility or changes a GitHub setting/);
  });
});
