import type { Scoped } from "@/lib/db/scoped";
import { ok, type Result } from "@/lib/result";
import { parsePreferences, toPreferencesDocument, type Preferences, type PreferencesInput, type PreferenceIllustrationStyle } from "./schema";

export async function getPreferences(s: Scoped): Promise<Preferences> {
  const row = await s.profile.get();
  return parsePreferences(row?.preferences);
}

/** Replaces the whole document. Headline, resume, time zone and the drawing style are left as they are. */
export async function savePreferences(s: Scoped, input: PreferencesInput): Promise<Result<Preferences, never>> {
  const current = await getPreferences(s);
  const document = toPreferencesDocument(input, current.illustrationStyle);
  await s.profile.upsert({ preferences: document });
  return ok(document);
}

/** Saves the style new jobs are drawn in. Every other preference is kept. */
export async function saveIllustrationStyle(s: Scoped, style: PreferenceIllustrationStyle): Promise<void> {
  const current = await getPreferences(s);
  await s.profile.upsert({ preferences: { ...current, illustrationStyle: style } });
}
