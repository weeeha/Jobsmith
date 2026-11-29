import { describe, expect, it } from "vitest";
import { buildDocumentIndex, buildDocumentFile } from "@/lib/bridge/documents";
import type { ArtifactMeta, ArtifactRow } from "@/lib/db/scoped";

function meta(partial: Partial<ArtifactMeta> & { key: string }): ArtifactMeta {
  return {
    id: partial.key,
    kind: "research",
    title: partial.key,
    stageId: null,
    version: 1,
    refreshRequestedAt: null,
    refreshNote: null,
    updatedAt: new Date("2026-09-01T00:00:00.000Z"),
    ...partial,
  } as ArtifactMeta;
}

describe("buildDocumentIndex", () => {
  it("lists the job's documents then the company's, each by key, with the request or null", () => {
    const out = buildDocumentIndex({
      jobDocuments: [meta({ key: "cv", kind: "cv" }), meta({ key: "brief", refreshRequestedAt: new Date("2026-11-02T09:00:00.000Z"), refreshNote: "Look at funding" })],
      companyDocuments: [meta({ key: "recon", version: 3 })],
    });
    expect(out.map((e) => [e.key, e.scope])).toEqual([["brief", "opportunity"], ["cv", "opportunity"], ["recon", "company"]]);
    expect(out[0]!.refresh_request).toEqual({ requested_at: "2026-11-02T09:00:00.000Z", note: "Look at funding" });
    expect(out[1]!.refresh_request).toBeNull();
    expect(out[2]).toEqual({ key: "recon", kind: "research", scope: "company", version: 3, updated_at: "2026-09-01T00:00:00.000Z", refresh_request: null });
  });
});

describe("buildDocumentFile", () => {
  const row = {
    key: "recon",
    kind: "research",
    title: 'The "big" brief',
    version: 2,
    updatedAt: new Date("2026-09-01T00:00:00.000Z"),
    bodyMd: "# Recon\n\nBody.",
  } as ArtifactRow;

  it("writes frontmatter then a blank line then the body, strings JSON-quoted", () => {
    expect(buildDocumentFile({ row, scope: "company", stageLabel: "Recruiter screen" })).toBe(
      [
        "---",
        "jobsmith: document/v1",
        'key: "recon"',
        "kind: research",
        "scope: company",
        'title: "The \\"big\\" brief"',
        'stage: "Recruiter screen"',
        "version: 2",
        "updated: 2026-09-01T00:00:00.000Z",
        "---",
        "",
        "# Recon",
        "",
        "Body.",
      ].join("\n"),
    );
  });

  it("omits stage when there is none", () => {
    expect(buildDocumentFile({ row, scope: "opportunity", stageLabel: null })).not.toContain("stage:");
  });
});
