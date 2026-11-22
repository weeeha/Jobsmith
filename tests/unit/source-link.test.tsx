// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const source = vi.hoisted(() => ({ value: {} as Record<string, string | undefined> }));
vi.mock("@/lib/env", () => ({ env: () => ({ SOURCE_URL: source.value.SOURCE_URL }) }));
import { SourceLink } from "@/components/source-link";

afterEach(cleanup);

describe("SourceLink", () => {
  it("the link text is 'Source code' and the anchor has rel noopener noreferrer", () => {
    source.value = { SOURCE_URL: "https://example.org/src" };
    render(<SourceLink />);
    const link = screen.getByRole("link", { name: "Source code" });
    expect(link.getAttribute("href")).toBe("https://example.org/src");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("without any setting it points at the repository", () => {
    source.value = {};
    render(<SourceLink />);
    expect(screen.getByRole("link", { name: "Source code" }).getAttribute("href")).toMatch(/^https:\/\/github\.com\/weeeha\/jobsmith/);
  });
});
