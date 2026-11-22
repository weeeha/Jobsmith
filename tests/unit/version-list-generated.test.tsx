// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { VersionList } from "@/components/job/version-list";
import type { ArtifactMeta } from "@/lib/db/scoped";

const meta = (over: Partial<ArtifactMeta>): ArtifactMeta =>
  ({
    id: "a1", opportunityId: "op", companyId: null, stageId: null, key: "cv", version: 1, kind: "cv", title: "CV",
    contentHash: "h", sourceHash: "h", origin: "generated", editedAt: null, sentAt: null,
    createdAt: new Date("2026-11-22T10:00:00Z"), updatedAt: new Date("2026-11-22T10:00:00Z"), ...over,
  }) as ArtifactMeta;

describe("VersionList", () => {
  it("shows the origin word Generated and the fit brief note under a generated version", () => {
    render(
      <VersionList
        title="CV"
        documentKey="cv"
        basePath="/jobs/x"
        docRef={{ scope: "opportunity", key: "cv" }}
        compareBasePath="/jobs/x/compare"
        versions={[meta({ id: "a1" })]}
        generatedNotes={{ a1: "Generated from fit brief version 2" }}
      />,
    );
    expect(screen.getByText("Generated from fit brief version 2")).toBeTruthy();
    // The origin line starts with the word; the note is the second Generated line.
    expect(screen.getAllByText(/^Generated/, { selector: "p" })).toHaveLength(2);
  });

  it("shows no note for a version without one", () => {
    render(
      <VersionList title="CV" documentKey="cv" basePath="/jobs/x" docRef={{ scope: "opportunity", key: "cv" }} compareBasePath="/jobs/x/compare" versions={[meta({ id: "a1" })]} />,
    );
    expect(screen.queryByText(/Generated from fit brief/)).toBeNull();
  });
});
