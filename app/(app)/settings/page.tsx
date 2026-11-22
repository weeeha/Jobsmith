import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { listApiTokens } from "@/lib/auth/api-token";
import { getProfile, timeZoneOptions } from "@/lib/profile";
import { ApiTokensSection } from "@/components/settings/api-tokens-section";
import { AccountSection } from "@/components/settings/account-section";
import { ExportSection } from "@/components/settings/export-section";
import { loadAccountSummary } from "@/lib/account/summary";
import { ProfileSection } from "@/components/settings/profile-section";
import { VoiceSection } from "@/components/settings/voice-section";
import { SourceLink } from "@/components/source-link";
import { appVersion } from "@/lib/source-url";
import { env } from "@/lib/env";
import { getPrepSettings } from "@/lib/prep/settings";
import { getActivePack, packNotices } from "@/lib/packs/active";
import { getRegistry } from "@/lib/packs/registry";
import { vocabularyOf, labelFor, visibleKinds } from "@/lib/packs/vocabulary";
import { GENERIC_SENIORITY_LABELS } from "@/lib/preferences/schema";
import { getPreferences } from "@/lib/preferences/save";

export default async function SettingsPage(props: PageProps<"/settings">) {
  const user = await requireUser();
  const searchParams = await props.searchParams;
  const pendingToken = typeof searchParams.delete === "string" ? searchParams.delete : undefined;
  const s = scopedFor(user.id);
  const [tokens, profile, prep, storage, active, preferences, summary] = await Promise.all([
    listApiTokens(s),
    getProfile(s),
    getPrepSettings(s),
    s.asset.totals(),
    getActivePack(s),
    getPreferences(s),
    loadAccountSummary(user.id),
  ]);
  const packs = getRegistry()
    .list()
    .map(({ pack }) => {
      const vocabulary = vocabularyOf(pack);
      const own = new Set<string>(pack.seniority.map((level) => level.value));
      return {
        id: pack.id,
        name: pack.name,
        description: pack.description,
        stages: visibleKinds(vocabulary).map((kind) => ({ label: labelFor(vocabulary, kind) })),
        outsideSeniority: preferences.seniority.filter((value) => !own.has(value)).map((value) => GENERIC_SENIORITY_LABELS[value]),
      };
    });

  return (
    <div className="flex max-w-4xl flex-col gap-8 p-6">
      <h1 className="text-lg font-semibold">Settings</h1>
      {/* Grouped so the first section is :first-child and drops its hairline. */}
      <div className="flex flex-col gap-8">
        <ProfileSection profile={profile} timeZones={timeZoneOptions()} pack={{ packs, activeId: active.pack.id, notices: packNotices(active) }} />
        {/* No provider call here: the section loads the voice list itself, on demand. */}
        <VoiceSection provider={env().TTS?.provider ?? null} settings={prep} storage={storage} />
        <ApiTokensSection tokens={tokens} />
        <ExportSection />
        <AccountSection email={user.email} summary={summary} pendingToken={pendingToken} />
      </div>
      <footer className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span>Version {appVersion(process.env)}</span>
        <SourceLink />
      </footer>
    </div>
  );
}
