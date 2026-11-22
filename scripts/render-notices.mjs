#!/usr/bin/env node
// Writes THIRD_PARTY_NOTICES.md from scripts/notices.config.json and the
// upstream license texts in scripts/notices/. `node scripts/render-notices.mjs
// --check` fails when the committed file differs from a fresh render.
// The image's THIRD_PARTY_LICENSES.txt (spec 5.6) is a separate file.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..");

// source is the upstream repository and ref the commit the license text was
// copied from. Super AI Components is listed only once it is licensed.
export const ENTRIES = [
  { id: "shadcn-ui", name: "shadcn/ui components", license: "MIT", source: "https://github.com/shadcn-ui/ui", ref: "bfa64ff4d1cb", file: "shadcn-ui.txt", covers: "components/ui" },
  { id: "minimal-design-system", name: "Minimal Design System token file", license: "MIT", source: "https://github.com/weeeha/Minimal-Design-System", ref: "21610c6", file: "minimal-design-system.txt", covers: "app/globals.css token ramps" },
  { id: "super-ai", name: "Super AI Components", license: "LICENSE_NOT_SET", source: "SUPER_AI_REPO_NOT_SET", ref: "", file: "super-ai.txt", covers: "components/super-ai", needsLicensed: true },
  { id: "geist", name: "Geist", license: "OFL-1.1", source: "https://github.com/vercel/geist-font", ref: "ef2597cfc42f", file: "geist.txt", covers: "the interface font" },
  { id: "source-sans", name: "Source Sans 3", license: "OFL-1.1", source: "https://github.com/adobe-fonts/source-sans", ref: "87b37a2daaed", file: "source-sans.txt", covers: "exported documents" },
  { id: "source-serif", name: "Source Serif 4", license: "OFL-1.1", source: "https://github.com/adobe-fonts/source-serif", ref: "80d3f8894c09", file: "source-serif.txt", covers: "exported documents" },
  { id: "disposable-domains", name: "Disposable email domain list", license: "CC0-1.0", source: "https://github.com/disposable-email-domains/disposable-email-domains", ref: "9cf2bee345b0", file: "disposable.txt", covers: "sign-up checks" },
];

export function renderNotices(config, readText) {
  const parts = [
    "# Third-party notices",
    "",
    "Jobsmith itself is AGPL-3.0-only. The files below are vendored or bundled with their own licenses, copied unchanged from the upstream source named in each entry. Regenerate this file with `node scripts/render-notices.mjs`.",
  ];
  for (const e of ENTRIES) {
    if (e.needsLicensed && !config.superAiComponentsLicensed) continue;
    const text = readText(e.file).trim();
    if (!text) throw new Error(`license text for ${e.name} is empty`);
    parts.push(
      "",
      `## ${e.name}`,
      "",
      `- License: ${e.license}`,
      `- Source: ${e.source}${e.ref ? ` at ${e.ref}` : ""}`,
      `- Used for: ${e.covers}`,
      "",
      "```text",
      text,
      "```",
    );
  }
  return `${parts.join("\n")}\n`;
}

function main() {
  const config = JSON.parse(readFileSync(path.join(HERE, "notices.config.json"), "utf8"));
  const out = renderNotices(config, (f) => readFileSync(path.join(HERE, "notices", f), "utf8"));
  const target = path.join(ROOT, "THIRD_PARTY_NOTICES.md");
  if (process.argv.includes("--check")) {
    if (readFileSync(target, "utf8") !== out) {
      console.error("render-notices: THIRD_PARTY_NOTICES.md is out of date; run node scripts/render-notices.mjs");
      process.exit(1);
    }
    return;
  }
  writeFileSync(target, out);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
