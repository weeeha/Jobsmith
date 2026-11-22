#!/usr/bin/env node
// Replaces the PROJECT_EMAIL_NOT_SET marker with the project address in the
// community files. Usage: node scripts/set-project-email.mjs <address>
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const MARKER = "PROJECT_EMAIL_NOT_SET";
export const FILES = [
  "CONTRIBUTING.md",
  "MAINTAINERS.md",
  "CODE_OF_CONDUCT.md",
  "CLA.md",
  "SECURITY.md",
  ".github/ISSUE_TEMPLATE/config.yml",
];

const ADDRESS = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

// Pure: returns a new map with the marker replaced in every file.
export function setProjectEmail(files, address) {
  if (!ADDRESS.test(address)) {
    throw new Error(`Not an email address of the form local@domain.tld: ${address}`);
  }
  return Object.fromEntries(Object.entries(files).map(([name, text]) => [name, text.split(MARKER).join(address)]));
}

function main() {
  const address = process.argv[2];
  if (!address) {
    console.error("Usage: node scripts/set-project-email.mjs <address>");
    process.exit(1);
  }
  const present = FILES.filter((f) => existsSync(f));
  const next = setProjectEmail(Object.fromEntries(present.map((f) => [f, readFileSync(f, "utf8")])), address);
  for (const [f, text] of Object.entries(next)) writeFileSync(f, text);
  console.log(`set-project-email: updated ${present.length} of ${FILES.length} files`);
  for (const f of FILES) if (!present.includes(f)) console.log(`  missing, skipped: ${f}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
