#!/usr/bin/env node
// Lists every owner placeholder (a name ending in _NOT_SET) in the tracked
// files, with the files that hold it. Until the owner has filled them all,
// this is the visible list of what is pending before a public release.
// Usage: node scripts/pending-markers.mjs
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const MARKER = /\b[A-Z][A-Z0-9_]*_NOT_SET\b/g;
// Plans and specs quote the markers as data; the scripts that rewrite them
// and the tests that check them name them on purpose.
const SKIP = [/^scripts\/set-project-email\.mjs$/, /^docs\/superpowers\//, /^tests\//, /^scripts\/pending-markers\.mjs$/];

/** Pure: { marker: [files] } for a map of file name to text. */
export function findMarkers(files) {
  const found = {};
  for (const [name, text] of Object.entries(files)) {
    for (const marker of new Set(text.match(MARKER) ?? [])) (found[marker] ??= []).push(name);
  }
  return found;
}

export function trackedTextFiles() {
  const names = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
  const files = {};
  for (const name of names) {
    if (SKIP.some((re) => re.test(name))) continue;
    try {
      const text = readFileSync(name, "utf8");
      if (!text.includes("\0")) files[name] = text;
    } catch {
      // a deleted or unreadable path is not a text file with a marker
    }
  }
  return files;
}

function main() {
  const found = findMarkers(trackedTextFiles());
  const markers = Object.keys(found).sort();
  if (markers.length === 0) {
    console.log("pending-markers: none");
    return;
  }
  for (const m of markers) console.log(`${m}\n  ${found[m].join("\n  ")}`);
  console.log(`pending-markers: ${markers.length} placeholders still to fill`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
