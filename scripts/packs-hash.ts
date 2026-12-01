import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { checkPackHashes, packFileHash } from "../lib/packs/hash";

// Records "<id>@<version>": sha256 for each built-in pack missing from packs/pack-hashes.json.
// An existing entry is never rewritten: change a pack's content and its version together.
const dir = path.resolve(process.cwd(), "packs");
const hashFile = path.join(dir, "pack-hashes.json");
const recorded: Record<string, string> = existsSync(hashFile) ? JSON.parse(readFileSync(hashFile, "utf8")) : {};

const files: Record<string, string> = {};
for (const name of readdirSync(dir).sort()) {
  if (!name.endsWith(".json") || name === "schema.json" || name === "pack-hashes.json") continue;
  const text = readFileSync(path.join(dir, name), "utf8");
  const parsed = JSON.parse(text) as { id: string; version: number };
  files[`${parsed.id}@${parsed.version}`] = text;
}

if (process.argv.includes("--check")) {
  const problems = checkPackHashes(files, recorded);
  for (const p of problems) console.error(p.message);
  process.exit(problems.length ? 1 : 0);
}

let added = 0;
for (const [key, text] of Object.entries(files)) {
  if (recorded[key] === undefined) {
    recorded[key] = packFileHash(text);
    added += 1;
  }
}
writeFileSync(hashFile, `${JSON.stringify(recorded, null, 2)}\n`);
console.info(`pack-hashes.json: ${added} added`);
const problems = checkPackHashes(files, recorded);
for (const p of problems) console.error(p.message);
process.exit(problems.length ? 1 : 0);
