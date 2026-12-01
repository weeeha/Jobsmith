import { builtinPacks, productDesignPack } from "@/lib/packs/builtin";
import { loadRegistry, setRegistry } from "@/lib/packs/registry";
import type { Pack } from "@/lib/packs/schema";

// Installs a registry of the built-ins plus `packs` for the current test.
export function withRegistry(packs: Pack[]): void {
  setRegistry(loadRegistry({ builtins: [...builtinPacks(), ...packs] }));
}

export function resetRegistry(): void {
  setRegistry(null);
}

import { vocabularyOf } from "@/lib/packs/vocabulary";

export function productDesignVocab() {
  return vocabularyOf(productDesignPack());
}
