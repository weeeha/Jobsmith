import { describe, expect, it } from "vitest";
import { splitFrontmatter } from "@/cli/src/frontmatter";

describe("splitFrontmatter", () => {
  it("returns no data and the whole text when there is no frontmatter block", () => {
    expect(splitFrontmatter("# Title\n\nBody.\n")).toEqual({ data: {}, body: "# Title\n\nBody.\n" });
  });

  it("parses a flat key: value block and strips it from the body", () => {
    const text = '---\nkind: research\nscope: company\ntitle: "Company recon"\n---\n# Recon\n\nText.\n';
    expect(splitFrontmatter(text)).toEqual({
      data: { kind: "research", scope: "company", title: "Company recon" },
      body: "# Recon\n\nText.\n",
    });
  });

  it("tolerates a leading BOM and CRLF line endings", () => {
    const text = "﻿---\r\nkind: debrief\r\n---\r\n# Debrief\r\n";
    expect(splitFrontmatter(text)).toEqual({ data: { kind: "debrief" }, body: "# Debrief\n" });
  });

  it("treats a block that starts with --- but never closes as having no frontmatter at all", () => {
    const text = "---\nkind: debrief\n# Debrief\n";
    expect(splitFrontmatter(text)).toEqual({ data: {}, body: text });
  });

  it("strips matching quotes from a quoted value but leaves an unquoted value untouched", () => {
    const text = '---\ntitle: "Quoted title"\nstage: Unquoted stage\n---\nBody\n';
    expect(splitFrontmatter(text).data).toEqual({ title: "Quoted title", stage: "Unquoted stage" });
  });

  it("ignores a line inside the block that is not itself a key: value pair", () => {
    const text = "---\nkind: debrief\nnot a valid line\nstage: Final loop\n---\nBody\n";
    expect(splitFrontmatter(text).data).toEqual({ kind: "debrief", stage: "Final loop" });
  });

  it("reads the context pack line as one more key and leaves the others untouched", () => {
    const text = '---\njobsmith: context/v1\ncurrent_stage_kind: saved\npack: product-design@1\ngenerated: 2026-09-23T18:00:00.000Z\n---\nBody\n';
    expect(splitFrontmatter(text).data).toEqual({
      jobsmith: "context/v1",
      current_stage_kind: "saved",
      pack: "product-design@1",
      generated: "2026-09-23T18:00:00.000Z",
    });
  });

  it("reads a double-quoted value with JSON.parse first, so escapes come back", () => {
    const text = '---\ntitle: "The \\"big\\" brief"\nkey: "a\\\\b"\n---\nBody\n';
    expect(splitFrontmatter(text).data).toEqual({ title: 'The "big" brief', key: "a\\b" });
  });

  it("falls back to stripping the quotes when the quoted value is not valid JSON", () => {
    const text = '---\ntitle: "Say \\q"\nstage: \'Single\'\n---\nBody\n';
    expect(splitFrontmatter(text).data).toEqual({ title: "Say \\q", stage: "Single" });
  });
});
