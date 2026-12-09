import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { getActivePack } from "@/lib/packs/active";
import { getPreferences } from "@/lib/preferences/save";
import { PreferencesForm } from "@/components/preferences/preferences-form";
import { TestPostingBox } from "@/components/preferences/test-posting-box";

// Sets the timeout of this page's own server actions (the Next 16 docs on
// page-level maxDuration). The test box reads a link (up to 8 seconds),
// extracts its fields (up to 15) and scores it (up to 20).
export const maxDuration = 60;

export default async function PreferencesPage() {
  const user = await requireUser();
  const s = scopedFor(user.id);
  const preferences = await getPreferences(s);
  const levels = (await getActivePack(s)).pack.seniority;
  return (
    <div className="page-column flex flex-col gap-6 px-4 pt-5 pb-6 md:px-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl leading-7 font-semibold">Preferences</h1>
        <p className="max-w-160 text-sm text-muted-foreground">
          New jobs are checked against these. Hard filters run in code with no AI. The rest goes to the fit score,
          together with your resume.
        </p>
      </div>
      <PreferencesForm preferences={preferences} levels={levels} />
      <TestPostingBox />
    </div>
  );
}
