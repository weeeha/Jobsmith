import type { Scoped } from "@/lib/db/scoped";

import { meSectionSchemas, parseMe, type MeDoc, type MeSection } from "@/lib/me/doc";

/**
 * Saves one section of the Me document. Only that section's keys are written, in one
 * statement, so a stale form cannot undo another section. The header also writes the
 * headline. resumeMd is never touched.
 */
export type MeSaveResult =
  | { ok: true; data: MeDoc }
  | { ok: false; code: "invalid"; message: string; fields: Record<string, string> };

export async function saveMeSection(s: Scoped, section: MeSection, value: unknown): Promise<MeSaveResult> {
  const parsed = meSectionSchemas[section].safeParse(value);
  if (!parsed.success) {
    // Every message keyed by its path, like "experience.0.end", for the form to show beside the field.
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join(".");
      if (!(key in fields)) fields[key] = issue.message;
    }
    return { ok: false, code: "invalid", message: parsed.error.issues[0]?.message ?? "Check the fields and try again.", fields };
  }
  const data = parsed.data as Partial<Omit<MeDoc, "version">> & { headline?: string };
  if (section === "header") {
    const { headline, ...rest } = data;
    await s.profile.setMeKeys(rest);
    await s.profile.upsert({ headline: !headline ? null : headline });
  } else {
    await s.profile.setMeKeys(data);
  }
  const row = await s.profile.get();
  return { ok: true, data: parseMe(row?.me) };
}
