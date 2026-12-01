import { describe, expect, it } from "vitest";
import { normalizeGenerated } from "@/lib/generate/normalize";

describe("normalizeGenerated", () => {
  it("makes line endings LF and trims trailing spaces", () => {
    expect(normalizeGenerated("a  \r\nb\t\rc\n")).toBe("a\nb\nc\n");
  });

  it("turns curly quotes into ASCII quotes", () => {
    expect(normalizeGenerated("“Hi,” she said. It’s ‘fine’.")).toBe('"Hi," she said. It\'s \'fine\'.\n');
  });

  it("turns long dashes into a hyphen and the ellipsis into three dots", () => {
    expect(normalizeGenerated("one—two – three…")).toBe("one-two - three...\n");
  });

  it("turns a no-break space into a space", () => {
    expect(normalizeGenerated("a b")).toBe("a b\n");
  });

  it("unwraps a document wrapped in a markdown fence", () => {
    expect(normalizeGenerated("```markdown\n# CV\n\n- one\n```")).toBe("# CV\n\n- one\n");
    expect(normalizeGenerated("```\n# CV\n```")).toBe("# CV\n");
  });

  it("leaves a fence inside the document alone", () => {
    const doc = "# CV\n\n```\ncode\n```\n";
    expect(normalizeGenerated(doc)).toBe(doc);
  });

  it("is idempotent", () => {
    const once = normalizeGenerated("```md\n“A” — b  \r\n```");
    expect(normalizeGenerated(once)).toBe(once);
  });
});
