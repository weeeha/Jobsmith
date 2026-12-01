import { builtinPacks } from "./builtin";
import { PackError, readPackFiles } from "./files";
import { parsePack, type Pack } from "./schema";

export { PackError, ENV_NAMES as PACK_ENV_NAMES } from "./files";

export const DEFAULT_PACK_ID = "product-design";
const ISSUES_SHOWN = 5;

export type LoadedPack = { pack: Pack; source: "builtin" | { file: string } };
export type PackRegistry = { list(): LoadedPack[]; get(id: string): LoadedPack | undefined };

function sourceName(source: LoadedPack["source"]): string {
  return source === "builtin" ? "builtin" : source.file;
}

// Built-ins first, then every pack file in sorted order. The first bad file stops the load.
export function loadRegistry(options: { dir?: string; builtins?: Pack[] }): PackRegistry {
  const loaded: LoadedPack[] = (options.builtins ?? builtinPacks()).map((pack) => ({ pack, source: "builtin" }));
  const byId = new Map<string, LoadedPack>();
  for (const entry of loaded) byId.set(entry.pack.id, entry);

  if (options.dir) {
    for (const { file, raw } of readPackFiles(options.dir)) {
      const parsed = parsePack(raw);
      if (!parsed.ok) {
        const issues = parsed.issues
          .slice(0, ISSUES_SHOWN)
          .map((issue) => `${issue.path}: ${issue.message}`)
          .join("; ");
        throw new PackError(`${file}: ${issues}`);
      }
      const taken = byId.get(parsed.pack.id);
      if (taken) {
        const by = taken.source === "builtin" ? taken.pack.id : sourceName(taken.source);
        throw new PackError(`${file}: id: already used by ${by}`);
      }
      const entry: LoadedPack = { pack: parsed.pack, source: { file } };
      loaded.push(entry);
      byId.set(parsed.pack.id, entry);
    }
  }

  return {
    list: () => [...loaded],
    get: (id) => byId.get(id),
  };
}

let memo: PackRegistry | null = null;

export function getRegistry(): PackRegistry {
  if (memo) return memo;
  const registry = loadRegistry({ dir: process.env.PACKS_DIR || undefined, builtins: builtinPacks() });
  // Ids, versions and sources only: never a prompt or any other pack text.
  console.info(
    "[packs]",
    JSON.stringify({
      packs: registry.list().map(({ pack, source }) => ({ id: pack.id, version: pack.version, source: sourceName(source) })),
    }),
  );
  memo = registry;
  return registry;
}

// Tests only: install a registry, or pass null to clear the memo.
export function setRegistry(registry: PackRegistry | null): void {
  memo = registry;
}
