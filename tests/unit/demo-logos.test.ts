import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { companyLogoUrl } from "@/lib/companies/logo-url";
import { DEMO_COMPANIES } from "@/lib/demo/content";
import { DEMO_LOGOS, demoLogoFor } from "@/lib/demo/logos";

describe("demo company sample logos", () => {
  it("gives Acme Robotics, Lumen Health and Northwind Labs a logo each, and leaves the other demo companies on initials", () => {
    const withLogo = DEMO_COMPANIES.filter((company) => demoLogoFor(company.domain) !== null).map((company) => company.name);
    expect(withLogo.sort()).toEqual(["Acme Robotics", "Lumen Health", "Northwind Labs"]);
    expect(DEMO_COMPANIES.length - withLogo.length).toBeGreaterThan(0);
  });

  it("keys every sample logo on a reserved .example domain that a demo company uses", () => {
    const domains = new Set(DEMO_COMPANIES.map((company) => company.domain));
    for (const domain of Object.keys(DEMO_LOGOS)) {
      expect(domain).toMatch(/\.example$/);
      expect(domains.has(domain)).toBe(true);
    }
  });

  it("ships each logo as a distinct SVG file in public/ with nothing that runs", () => {
    const sources = Object.values(DEMO_LOGOS).map((url) => {
      expect(url).toMatch(/^\/demo-logos\/[a-z-]+\.svg$/);
      return readFileSync(path.join(process.cwd(), "public", url), "utf8");
    });
    expect(new Set(sources).size).toBe(sources.length);
    for (const svg of sources) {
      expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 64 64">/);
      expect(svg).not.toMatch(/<script|\bon[a-z]+=|href=|<image|<foreignObject/i);
    }
  });
});

describe("companyLogoUrl", () => {
  it("prefers the user's upload, even for a demo company", () => {
    expect(companyLogoUrl({ logoAssetId: "a1", domain: "acme-robotics.example" })).toBe("/api/assets/a1");
  });

  it("falls back to the demo company's sample logo, whatever the domain's case", () => {
    expect(companyLogoUrl({ logoAssetId: null, domain: "acme-robotics.example" })).toBe("/demo-logos/acme-robotics.svg");
    expect(companyLogoUrl({ logoAssetId: null, domain: " Lumen-Health.example " })).toBe("/demo-logos/lumen-health.svg");
  });

  it("is null, so the initials show, for a company with no upload and no demo domain", () => {
    expect(companyLogoUrl({ logoAssetId: null, domain: null })).toBeNull();
    expect(companyLogoUrl({ logoAssetId: null, domain: "brightwater-games.example" })).toBeNull();
    // A real company that shares a demo company's name gets no sample logo.
    expect(companyLogoUrl({ logoAssetId: null, domain: "acmerobotics.com" })).toBeNull();
    expect(companyLogoUrl({})).toBeNull();
  });
});
