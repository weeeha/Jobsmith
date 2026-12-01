// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { DocumentList } from "@/components/job/document-list";
import type { ArtifactMeta } from "@/lib/db/scoped";
import type { DocGroup } from "@/lib/artifacts/tabs";

const NOW = new Date("2026-03-01T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

function doc(key: string, kind: string, createdAt: Date, over: Partial<ArtifactMeta> = {}): ArtifactMeta {
  return {
    id: `id-${key}`,
    key,
    kind,
    title: `Title ${key}`,
    version: 2,
    createdAt,
    editedAt: null,
    sentAt: null,
    opportunityId: "o1",
    companyId: null,
    ...over,
  } as unknown as ArtifactMeta;
}

function render1(docs: ArtifactMeta[], now?: Date) {
  const groups: DocGroup[] = [{ id: "g", heading: "", docs }];
  return render(<DocumentList label="Docs" groups={groups} selected={null} basePath="/jobs/x" tab="research" now={now} />);
}

describe("DocumentList age", () => {
  it("shows '41 days old' beside a research, fit brief or people notes document older than 30 days, and nothing for a cv or a fresh document", () => {
    const old = daysAgo(41);
    const { container } = render1(
      [
        doc("r", "research", old),
        doc("f", "fit_brief", old),
        doc("p", "people_notes", old),
        doc("c", "cv", old),
        doc("n", "research", daysAgo(3)),
      ],
      NOW,
    );
    const lines = [...container.querySelectorAll("li p")].map((p) => p.textContent);
    expect(lines[0]).toContain("41 days old");
    expect(lines[1]).toContain("41 days old");
    expect(lines[2]).toContain("41 days old");
    expect(lines[3]).not.toContain("days old");
    expect(lines[4]).not.toContain("days old");
  });

  it("shows no age when no clock is passed", () => {
    const { container } = render1([doc("r", "research", daysAgo(41))]);
    expect(container.textContent).not.toContain("days old");
  });
});
