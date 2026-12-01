#!/usr/bin/env node
// Fails a pull request that changes app/, components/, lib/, cli/, packs/ or
// deploy/ without touching CHANGELOG.md, unless it carries the no-changelog
// label. Usage: CHANGED_FILES="<one path per line>" PR_LABELS='["a","b"]' node scripts/changelog-check.mjs
import { pathToFileURL } from "node:url";

const WATCHED = ["app/", "components/", "lib/", "cli/", "packs/", "deploy/"];
export const SKIP_LABEL = "no-changelog";

export function changelogProblem(changedFiles, labels, changelogChanged) {
  if (changelogChanged || labels.includes(SKIP_LABEL)) return null;
  const hit = changedFiles.find((f) => WATCHED.some((dir) => f.startsWith(dir)));
  if (!hit) return null;
  return `${hit} changed but CHANGELOG.md did not. Add a line under Unreleased, or label the pull request ${SKIP_LABEL}.`;
}

function main() {
  const changed = (process.env.CHANGED_FILES ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
  let labels = [];
  try {
    labels = JSON.parse(process.env.PR_LABELS || "[]");
  } catch {
    console.error("changelog-check: PR_LABELS is not JSON");
    process.exit(2);
  }
  const problem = changelogProblem(changed, labels, changed.includes("CHANGELOG.md"));
  if (problem) {
    console.error(`changelog-check: ${problem}`);
    process.exit(1);
  }
  console.log("changelog-check: ok");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
