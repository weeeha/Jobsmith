import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ENTRIES, renderNotices } from "../../scripts/render-notices.mjs";

const SCRIPTS = path.join(__dirname, "../../scripts");
const read = (f: string) =>
  f === "super-ai.txt" ? "Super AI license text for the test." : readFileSync(path.join(SCRIPTS, "notices", f), "utf8");
const render = (licensed: boolean) => renderNotices({ superAiComponentsLicensed: licensed }, read);

describe("THIRD_PARTY_NOTICES.md", () => {
  it("lists shadcn/ui components (MIT), the Minimal Design System token file (MIT), Geist, Source Sans 3 and Source Serif 4 (OFL-1.1) and the disposable domain list (CC0), each with license text", () => {
    const out = render(false);
    for (const name of ["shadcn/ui components", "Minimal Design System token file", "Geist", "Source Sans 3", "Source Serif 4", "Disposable email domain list"]) {
      expect(out).toContain(`## ${name}`);
    }
    expect(out).toContain("SIL Open Font License, Version 1.1");
    expect(out).toContain("Permission is hereby granted, free of charge");
    expect(out).toContain("CC0 1.0 Universal");
    expect(out.match(/- License: OFL-1.1/g)).toHaveLength(3);
    expect(out.match(/- License: MIT/g)).toHaveLength(2);
  });

  it("omits Super AI Components while superAiComponentsLicensed is false and includes it when true", () => {
    expect(render(false)).not.toContain("Super AI Components");
    expect(render(true)).toContain("## Super AI Components");
  });

  it("no entry is empty and none names a person or address", () => {
    expect(() => renderNotices({ superAiComponentsLicensed: false }, () => "  ")).toThrow(/empty/);
    for (const e of ENTRIES) {
      const prose = [e.name, e.license, e.source, e.covers].join(" ");
      expect(prose).not.toMatch(/@[a-z0-9-]+\.[a-z]/i);
    }
  });

  it("the committed file matches a fresh render", () => {
    const config = JSON.parse(readFileSync(path.join(SCRIPTS, "notices.config.json"), "utf8"));
    const committed = readFileSync(path.join(SCRIPTS, "..", "THIRD_PARTY_NOTICES.md"), "utf8");
    expect(committed).toBe(renderNotices(config, read));
  });
});
