#!/usr/bin/env node
// Moves package.json, cli/package.json and cli/src/version.ts to one version
// and files the Unreleased changelog body under that version.
//   node scripts/bump-version.mjs <version>          writes the files
//   node scripts/bump-version.mjs --check <version>  names every file that differs
// Core has no scripts/check-version.mjs yet (milestone 33 to 35), so the check
// lives here and is exported as checkVersion.
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
const VERSION_TS = /export const CLI_VERSION = "([^"]*)";/;

export function parseVersion(version) {
  const m = SEMVER.exec(version);
  if (!m) return null;
  return { core: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ?? null };
}

// Negative when a < b, following semver precedence (a release beats its -rc).
export function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  for (let i = 0; i < 3; i++) if (pa.core[i] !== pb.core[i]) return pa.core[i] - pb.core[i];
  if (pa.pre === pb.pre) return 0;
  if (pa.pre === null) return 1;
  if (pb.pre === null) return -1;
  const xs = pa.pre.split(".");
  const ys = pb.pre.split(".");
  for (let i = 0; i < Math.max(xs.length, ys.length); i++) {
    if (xs[i] === undefined) return -1;
    if (ys[i] === undefined) return 1;
    const xn = /^\d+$/.test(xs[i]);
    const yn = /^\d+$/.test(ys[i]);
    if (xn && yn) {
      if (Number(xs[i]) !== Number(ys[i])) return Number(xs[i]) - Number(ys[i]);
    } else if (xn) return -1;
    else if (yn) return 1;
    else if (xs[i] !== ys[i]) return xs[i] < ys[i] ? -1 : 1;
  }
  return 0;
}

function jsonVersion(text) {
  return JSON.parse(text).version;
}

// Returns the files whose version differs from `version` as { file, found }.
export function checkVersion(files, version) {
  const found = [
    { file: "package.json", found: jsonVersion(files.packageJson) },
    { file: "cli/package.json", found: jsonVersion(files.cliPackageJson) },
    { file: "cli/src/version.ts", found: VERSION_TS.exec(files.cliVersionTs)?.[1] ?? null },
  ];
  return found.filter((f) => f.found !== version);
}

function setJsonVersion(text, version) {
  // Replace the first top-level "version" value so the file keeps its layout.
  const next = text.replace(/("version"\s*:\s*)"[^"]*"/, `$1"${version}"`);
  if (next === text && jsonVersion(text) !== version) throw new Error("no version field to replace");
  return next;
}

export function moveUnreleased(changelog, version, date) {
  const marker = "## [Unreleased]";
  const start = changelog.indexOf(marker);
  if (start === -1) throw new Error("CHANGELOG.md has no ## [Unreleased] heading");
  const bodyStart = start + marker.length;
  const rest = changelog.slice(bodyStart);
  const nextHeading = rest.search(/^## \[/m);
  const body = nextHeading === -1 ? rest : rest.slice(0, nextHeading);
  const tail = nextHeading === -1 ? "" : rest.slice(nextHeading);
  const trimmed = body.replace(/^\s+|\s+$/g, "");
  const filed = `## [${version}] - ${date}\n\n${trimmed}`.replace(/\s+$/, "");
  return `${changelog.slice(0, start)}${marker}\n\n${filed}\n${tail ? `\n${tail}` : ""}`;
}

export function bumpVersion(files, version, date) {
  if (!parseVersion(version)) throw new Error(`${version} is not a semantic version`);
  const current = jsonVersion(files.packageJson);
  if (parseVersion(current) && compareVersions(version, current) < 0) {
    throw new Error(`${version} is lower than the current version ${current}`);
  }
  return {
    packageJson: setJsonVersion(files.packageJson, version),
    cliPackageJson: setJsonVersion(files.cliPackageJson, version),
    cliVersionTs: files.cliVersionTs.replace(VERSION_TS, `export const CLI_VERSION = "${version}";`),
    changelog: moveUnreleased(files.changelog, version, date),
  };
}

const PATHS = {
  packageJson: "package.json",
  cliPackageJson: "cli/package.json",
  cliVersionTs: "cli/src/version.ts",
  changelog: "CHANGELOG.md",
};

function readAll() {
  return Object.fromEntries(Object.entries(PATHS).map(([k, p]) => [k, readFileSync(p, "utf8")]));
}

function main(argv) {
  const check = argv[0] === "--check";
  const version = check ? argv[1] : argv[0];
  if (!version) {
    console.error("usage: node scripts/bump-version.mjs [--check] <version>");
    process.exit(2);
  }
  const files = readAll();
  if (check) {
    const bad = checkVersion(files, version);
    if (bad.length === 0) {
      console.log(`bump-version: all three files are at ${version}`);
      return;
    }
    for (const b of bad) console.error(`bump-version: ${b.file} is ${b.found ?? "missing"}, expected ${version}`);
    process.exit(1);
  }
  try {
    const date = new Date().toISOString().slice(0, 10);
    const next = bumpVersion(files, version, date);
    for (const [k, p] of Object.entries(PATHS)) writeFileSync(p, next[k]);
    console.log(`bump-version: ${version} (${date}) written to ${Object.values(PATHS).join(", ")}`);
  } catch (e) {
    console.error(`bump-version: ${e.message}`);
    process.exit(1);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main(process.argv.slice(2));
