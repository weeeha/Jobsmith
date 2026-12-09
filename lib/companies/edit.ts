import { z } from "zod";
import type { CompanyFields, Scoped } from "@/lib/db/scoped";
import { type Result, ok, fail } from "@/lib/result";
import { ATS_KINDS, ATS_REGIONS, type AtsKind, type AtsRegion } from "@/lib/pipeline/values";
import { companyNameKey } from "@/lib/companies/name-key";
import { nameKeyTakenBy } from "@/lib/companies/match";
import { dedupeHash } from "@/lib/intake/dedupe";

// The short description under a company's name; the database checks the same limit.
export const SUMMARY_MAX = 160;

// Every optional field is nullable as well as optional: `undefined` leaves the
// column unchanged and `null` clears it, because the Edit company dialog has no
// separate clear control. The name and the ATS region cannot be cleared.
export const updateCompanySchema = z.object({
  name: z.string().trim().min(1, "Enter a company name.").max(200, "Use 200 characters or fewer.").optional(),
  domain: z.string().trim().min(1, "Enter a website.").nullable().optional(),
  careersUrl: z
    .url({ protocol: /^https?$/, error: "Enter a link that starts with http or https." })
    .nullable()
    .optional(),
  size: z.string().trim().min(1, "Enter a company size.").nullable().optional(),
  industry: z.string().trim().min(1, "Enter an industry.").nullable().optional(),
  hq: z.string().trim().min(1, "Enter a headquarters location.").nullable().optional(),
  notesMd: z.string().nullable().optional(),
  summary: z.string().trim().min(1, "Enter a short description.").max(SUMMARY_MAX, `Use ${SUMMARY_MAX} characters or fewer.`).nullable().optional(),
  atsKind: z.enum(ATS_KINDS).nullable().optional(),
  atsOrg: z.string().trim().min(1, "Enter the board name.").nullable().optional(),
  atsRegion: z.enum(ATS_REGIONS).optional(),
});

// The user's own notes on a company, saved from the profile's Notes tab.
// Blank text clears the notes.
export const NOTES_MAX = 50_000;
export const companyNotesSchema = z
  .string()
  .max(NOTES_MAX, "Use 50,000 characters or fewer.")
  .transform((text) => (text.trim() === "" ? null : text));

export type UpdateCompanyInput = {
  name?: string;
  domain?: string | null;
  careersUrl?: string | null;
  size?: string | null;
  industry?: string | null;
  hq?: string | null;
  notesMd?: string | null;
  summary?: string | null;
  atsKind?: AtsKind | null;
  atsOrg?: string | null;
  atsRegion?: AtsRegion;
};

// The Edit company form's fields. A blank field clears its column (null),
// because the dialog has no separate clear control.
export function companyInputFromForm(formData: FormData): Record<string, string | null> {
  const blankToNull = (value: FormDataEntryValue | null): string | null =>
    typeof value !== "string" || value.trim() === "" ? null : value;
  return {
    domain: blankToNull(formData.get("domain")),
    careersUrl: blankToNull(formData.get("careersUrl")),
    size: blankToNull(formData.get("size")),
    industry: blankToNull(formData.get("industry")),
    hq: blankToNull(formData.get("hq")),
    notesMd: blankToNull(formData.get("notesMd")),
    summary: blankToNull(formData.get("summary")),
  };
}

export type UpdateCompanyResult =
  | { ok: true; data: { renamed: boolean; aliasAdded: boolean; rehashed: number } }
  | { ok: false; code: "name_taken"; message: string; other: { id: string; name: string } }
  | { ok: false; code: "not_found" | "invalid" | "link_locked"; message: string };

export const LINK_LOCKED_MESSAGE = "Change the link from the tracking line.";

// Set by tracking on a tracked company; Feed's updateCompanyLink is their writer then.
const LINK_FIELDS = ["careersUrl", "atsKind", "atsOrg", "atsRegion"] as const;

/**
 * Edit, and rename, a company. One transaction: on a rename the company's jobs
 * are locked first, then the company row; the new name key is checked against
 * every company and alias, the old name is kept
 * as an alias and every job at the company is rehashed with the new name.
 * `tracked` is never written here.
 */
export async function updateCompany(s: Scoped, companyId: string, input: UpdateCompanyInput): Promise<UpdateCompanyResult> {
  const parsed = updateCompanySchema.safeParse(input);
  if (!parsed.success) {
    return fail("invalid", parsed.error.issues[0]?.message ?? "That is not valid.");
  }
  const data = parsed.data;

  return s.transaction(async (tx): Promise<UpdateCompanyResult> => {
    // A rename rehashes every job at the company, so it takes the jobs' locks
    // before the company row: the order every other writer uses.
    if (data.name !== undefined) await tx.opportunity.lockAllForCompany(companyId);
    const row = await tx.company.lockById(companyId);
    if (!row) return fail("not_found", "This company no longer exists.");

    if (row.tracked) {
      for (const field of LINK_FIELDS) {
        if (field in data && data[field] !== undefined && data[field] !== row[field]) {
          return fail("link_locked", LINK_LOCKED_MESSAGE);
        }
      }
    }

    const { name, ...fields } = data;
    const patch: Partial<CompanyFields> = { ...fields };
    let renamed = false;
    let aliasAdded = false;
    let rehashed = 0;

    if (name !== undefined && name !== row.name) {
      const nextKey = companyNameKey(name);
      if (nextKey === "") return fail("invalid", "Enter a company name.");
      renamed = true;
      patch.name = name;

      if (nextKey !== row.nameKey) {
        const owner = await nameKeyTakenBy(tx, nextKey);
        if (owner && owner.company.id !== row.id) {
          return {
            ok: false,
            code: "name_taken",
            message: `${owner.company.name} is already a company.`,
            other: { id: owner.company.id, name: owner.company.name },
          };
        }
        // Renaming back to one of this company's own aliases: that alias goes.
        const ownAlias = owner ? await tx.companyAlias.findByNameKey(nextKey) : null;
        if (ownAlias) await tx.companyAlias.deleteById(ownAlias.id);

        patch.nameKey = nextKey;
        await tx.company.update(row.id, patch);
        await tx.companyAlias.insert({ companyId: row.id, name: row.name, nameKey: row.nameKey, source: "rename" });
        aliasAdded = true;

        for (const job of await tx.opportunity.listByCompany(row.id)) {
          const hash = dedupeHash({ companyName: name, roleTitle: job.roleTitle, location: job.location });
          await tx.opportunity.update(job.id, { dedupeHash: hash });
          rehashed += 1;
        }
        return ok({ renamed, aliasAdded, rehashed });
      }
    }

    if (Object.keys(patch).length > 0) await tx.company.update(row.id, patch);
    return ok({ renamed, aliasAdded, rehashed });
  });
}

export async function removeAlias(s: Scoped, companyId: string, aliasId: string): Promise<Result<null, "not_found">> {
  const aliases = await s.companyAlias.listForCompany(companyId);
  if (!aliases.some((a) => a.id === aliasId)) return fail("not_found", "This alias no longer exists.");
  await s.companyAlias.deleteById(aliasId);
  return ok(null);
}
