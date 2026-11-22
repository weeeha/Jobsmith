import fs from "node:fs";
import path from "node:path";
import { PACK_MAX_BYTES } from "./schema";

export const ENV_NAMES = ["PACKS_DIR"] as const;
export const PACK_FILES_MAX = 20;

export class PackError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PackError";
  }
}

// Every *.json file directly inside `dir`, in sorted order. Subfolders and other
// file types are ignored. Any problem with the directory or a file throws a PackError.
export function readPackFiles(dir: string): { file: string; raw: unknown }[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    throw new PackError("PACKS_DIR: cannot read the directory");
  }
  const names = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => entry.name)
    .sort();
  if (names.length > PACK_FILES_MAX) throw new PackError(`PACKS_DIR: at most ${PACK_FILES_MAX} pack files`);

  return names.map((file) => {
    const full = path.join(dir, file);
    let size: number;
    try {
      size = fs.statSync(full).size;
    } catch {
      throw new PackError(`${file}: file: cannot be read`);
    }
    if (size > PACK_MAX_BYTES) throw new PackError(`${file}: file: at most ${PACK_MAX_BYTES} bytes`);
    let text: string;
    try {
      text = fs.readFileSync(full, "utf8");
    } catch {
      throw new PackError(`${file}: file: cannot be read`);
    }
    try {
      return { file, raw: JSON.parse(text) as unknown };
    } catch {
      throw new PackError(`${file}: file: not valid JSON`);
    }
  });
}
