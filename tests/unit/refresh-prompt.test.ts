import { describe, expect, it } from "vitest";
import { buildRefreshPrompt } from "@/lib/research/refresh-prompt";
import { refreshOffered } from "@/lib/research/kinds";

const document = { title: "Northwind research", key: "recon", version: 3, bodyMd: "# Recon\n\n## Product\nText.\n" };
const contextMd = "---\njobsmith: context/v1\n---\n# Context\n";

// The Contract's wording in the Milestone 23 plan README, character for character.
const EXPECTED = `You are updating a research document for a job search. Below are the job's context, a note for this refresh, and the document as it stands today.

Write a complete new version of the document. Keep the sections that still apply, add sections for anything new you can find, and remove what is no longer true. Return the whole document as markdown, not a list of changes and not only the parts that changed. Put nothing before or after the document.

State a fact only when you can source it, and give a link for each new claim. Where something is unknown, write "not stated".

Note for this refresh:
Check funding and headcount

Document: Northwind research (key recon, version 3)

<context>
---
jobsmith: context/v1
---
# Context

</context>

<document>
# Recon

## Product
Text.

</document>`;

describe("buildRefreshPrompt", () => {
  it("contains the note, the context document and the document's markdown, asks for the complete document back, and equals the Contract wording", () => {
    const text = buildRefreshPrompt({ note: "Check funding and headcount", contextMd, document });
    expect(text).toBe(EXPECTED);
    expect(text).toContain("Write a complete new version of the document.");
    expect(text).toContain(document.bodyMd);
    expect(text).toContain(contextMd);
  });

  it("says 'No note.' for a missing or blank note", () => {
    for (const note of [null, "", "   \n"]) {
      const text = buildRefreshPrompt({ note, contextMd, document });
      expect(text).toContain("Note for this refresh:\nNo note.\n\nDocument:");
    }
  });
});

describe("refreshOffered", () => {
  it("is offered on the latest version of a research kind, not on a cv or an older version", () => {
    expect(refreshOffered({ kind: "research", latest: true })).toBe(true);
    expect(refreshOffered({ kind: "fit_brief", latest: true })).toBe(true);
    expect(refreshOffered({ kind: "people_notes", latest: true })).toBe(true);
    expect(refreshOffered({ kind: "cv", latest: true })).toBe(false);
    expect(refreshOffered({ kind: "research", latest: false })).toBe(false);
  });
});
