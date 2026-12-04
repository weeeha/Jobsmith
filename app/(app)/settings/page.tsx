import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { listApiTokens } from "@/lib/auth/api-token";
import { getProfile, timeZoneOptions } from "@/lib/profile";
import { ApiTokensSection } from "@/components/settings/api-tokens-section";
import { CharacterSection } from "@/components/settings/character-section";
import { AccountSection } from "@/components/settings/account-section";
import { ExportSection } from "@/components/settings/export-section";
import { loadAccountSummary } from "@/lib/account/summary";
import { ProfileSection } from "@/components/settings/profile-section";
import { VoiceSection } from "@/components/settings/voice-section";
import { SpeakSection } from "@/components/settings/speak-section";
import { isSpeakOn } from "@/lib/prep/settings";
import { SourceLink } from "@/components/source-link";
import { appVersion } from "@/lib/source-url";
import { env } from "@/lib/env";
import { features } from "@/lib/hosted/features";
import { getBalance } from "@/lib/credits/balance";
import { dailyQuotas, usageLines } from "@/lib/credits/usage";
import { effectivePlan, PLANS } from "@/lib/billing/plans";
import { storageUsed } from "@/lib/quota/storage";
import { PlanSection } from "@/components/settings/plan-section";
import { openPortalAction, startCheckoutAction } from "./plan/actions";
import { UsageSection } from "@/components/settings/usage-section";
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
  const [tokens, profile, prep, storage, active, preferences, summary, speakOn] = await Promise.all([
    listApiTokens(s),
    getProfile(s),
    getPrepSettings(s),
    s.asset.totals(),
    getActivePack(s),
    getPreferences(s),
    loadAccountSummary(user.id),
    isSpeakOn(s),
  ]);
  const on = features();
  const now = new Date();
  const credits = on.credits ? await loadCreditsView(s, now) : null;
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
    <div className="page-column flex flex-col gap-8 px-4 pt-5 pb-6 md:px-6">
      <h1 className="text-xl leading-7 font-semibold">Settings</h1>
      {/* Grouped so the first section is :first-child and drops its hairline. */}
      <div className="flex flex-col gap-8">
        <ProfileSection profile={profile} timeZones={timeZoneOptions()} pack={{ packs, activeId: active.pack.id, notices: packNotices(active) }} />
        <CharacterSection />
        {/* No provider call here: the section loads the voice list itself, on demand. */}
        <VoiceSection provider={env().TTS?.provider ?? null} settings={prep} storage={storage} />
        <SpeakSection on={speakOn} />
        {credits && (
          <PlanSection
            plan={credits.plan}
            balance={credits.balance}
            trialEndsAt={credits.trialEndsAt}
            quotas={credits.quotas}
            storage={credits.storage}
            billing={on.billing}
            actions={on.billing ? { startCheckout: startCheckoutAction, openPortal: openPortalAction } : undefined}
          />
        )}
        {credits && <UsageSection lines={credits.lines} />}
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

async function loadCreditsView(s: ReturnType<typeof scopedFor>, now: Date) {
  const [balance, sub, quotas, lines, used] = await Promise.all([
    getBalance(s, now, { enabled: true }),
    s.subscription.get(),
    dailyQuotas(s, now),
    usageLines(s, now),
    storageUsed(s),
  ]);
  const plan = effectivePlan(sub, now);
  return {
    plan,
    balance: balance!,
    trialEndsAt: sub?.trialEndsAt ?? null,
    quotas,
    lines,
    storage: { used, limit: PLANS[plan].storageBytes },
  };
}
