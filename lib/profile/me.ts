import type { Scoped } from "@/lib/db/scoped";
import { fail, ok, type Result } from "@/lib/result";
import { meSectionSchemas, parseMe, type MeDoc, type MeSection } from "@/lib/me/doc";

/**
 * Saves one section of the Me document. Only that section's keys are written, in one
 * statement, so a stale form cannot undo another section. The header also writes the
 * headline. resumeMd is never touched.
 */
export async function saveMeSection(s: Scoped, section: MeSection, value: unknown): Promise<Result<MeDoc, "invalid">> {
  const parsed = meSectionSchemas[section].safeParse(value);
  if (!parsed.success) return fail("invalid", parsed.error.issues[0]?.message ?? "Check the fields and try again.");
  const data = parsed.data as Partial<Omit<MeDoc, "version">> & { headline?: string };
  if (section === "header") {
    const { headline, ...rest } = data;
    await s.profile.setMeKeys(rest);
    await s.profile.upsert({ headline: !headline ? null : headline });
  } else {
    await s.profile.setMeKeys(data);
  }
  const row = await s.profile.get();
  return ok(parseMe(row?.me));
}
