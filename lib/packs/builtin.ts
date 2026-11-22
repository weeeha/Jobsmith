import productDesign from "@/packs/product-design.json";
import { parsePack, type Pack } from "./schema";

// File name to imported module. A new built-in pack is one import and one line here.
export const BUILTIN_PACK_FILES: Record<string, unknown> = {
  "product-design.json": productDesign,
};

export function builtinPacks(): Pack[] {
  const packs: Pack[] = [];
  const seen = new Set<string>();
  for (const [file, raw] of Object.entries(BUILTIN_PACK_FILES)) {
    const parsed = parsePack(raw);
    if (!parsed.ok) {
      const first = parsed.issues[0];
      throw new Error(`builtin pack ${file}: ${first.path}: ${first.message}`);
    }
    if (seen.has(parsed.pack.id)) throw new Error(`builtin pack ${file}: id: duplicate ${parsed.pack.id}`);
    seen.add(parsed.pack.id);
    packs.push(parsed.pack);
  }
  return packs;
}

// The built-in product design pack, for code that has no profile to ask (funnel labels, fixtures).
export function productDesignPack(): Pack {
  const found = builtinPacks().find((pack) => pack.id === "product-design");
  if (!found) throw new Error("the product design pack is not built in");
  return found;
}
