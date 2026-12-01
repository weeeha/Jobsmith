import { createHash } from "node:crypto";

// Content hash of a pack file with LF line endings, so a checkout on any system agrees.
export function packFileHash(text: string): string {
  return createHash("sha256").update(text.replace(/\r\n/g, "\n"), "utf8").digest("hex");
}

export type HashProblem = { key: string; message: string };

// `files` maps "<id>@<version>" to the file text; `recorded` is packs/pack-hashes.json.
export function checkPackHashes(files: Record<string, string>, recorded: Record<string, string>): HashProblem[] {
  const problems: HashProblem[] = [];
  for (const [key, text] of Object.entries(files)) {
    const want = recorded[key];
    if (want === undefined) {
      problems.push({ key, message: `${key} has no recorded hash; run pnpm packs:hash` });
    } else if (want !== packFileHash(text)) {
      problems.push({ key, message: `${key} changed at the same version: bump the version, then run pnpm packs:hash` });
    }
  }
  return problems;
}
