import type { CompanyRow, Scoped } from "@/lib/db/scoped";
import { companyNameKey } from "@/lib/companies/name-key";

export type CompanyMatch = { company: CompanyRow; via: "name" | "alias" };

/**
 * Who owns a name key: a company by its own key first, then a company through
 * one of its aliases. A key belongs to one or the other, never both, so the
 * order only matters while a writer is in the middle of a rename.
 */
export async function nameKeyTakenBy(s: Scoped, nameKey: string): Promise<CompanyMatch | null> {
  if (nameKey === "") return null;
  const byName = await s.company.findByNameKey(nameKey);
  if (byName) return { company: byName, via: "name" };
  const alias = await s.companyAlias.findByNameKey(nameKey);
  if (!alias) return null;
  const owner = await s.company.getById(alias.companyId);
  return owner ? { company: owner, via: "alias" } : null;
}

/** The company a typed name means: name key, then alias; null when neither matches. */
export async function resolveCompany(s: Scoped, name: string): Promise<CompanyMatch | null> {
  return nameKeyTakenBy(s, companyNameKey(name));
}
