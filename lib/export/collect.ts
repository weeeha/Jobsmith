import type { Scoped } from "@/lib/db/scoped";
import { parseFeedSettings } from "@/lib/feed/settings";
import { parseMe } from "@/lib/me/doc";
import { parsePreferences } from "@/lib/preferences/schema";

export const EXPORT_FORMAT = "jobsmith-export";
export const EXPORT_VERSION = 8; // bumped by the Debrief cycle

export type ExportAccount = { email: string; name: string; createdAt: Date };

// userId is the same on every row of a one-user export, so it is left out.
function withoutUserId<T extends { userId: string }>(rows: T[]): Omit<T, "userId">[] {
  return rows.map(({ userId: _userId, ...rest }) => {
    void _userId;
    return rest;
  });
}

/**
 * Every row the user owns, as plain data. Never included: API token hashes
 * and rate counters, sessions, account rows (they hold the password hash) and
 * verification rows. Tokens appear only as name, prefix and dates.
 */
export async function collectExport(s: Scoped, account: ExportAccount, now: Date) {
  const [
    profile,
    companies,
    opportunities,
    stages,
    people,
    opportunityPeople,
    events,
    artifacts,
    apiTokens,
    prepQuestions,
    prepMarks,
    libraryItems,
    prepSessions,
    assets,
    ttsSegments,
    subscription,
    creditLedger,
    generations,
    feedSources,
    feedItems,
    scanRuns,
    companyAliases,
    messages,
    speakChecks,
    debriefs,
    debriefSuggestions,
    askedQuestions,
  ] = await Promise.all([
      s.profile.get(),
      s.company.list(),
      s.opportunity.listAll(),
      s.stage.listAll(),
      s.person.listAll(),
      s.opportunityPerson.listAll(),
      s.event.listAll(),
      s.artifact.listAll(),
      s.apiToken.list(),
      s.prepQuestion.listAll(),
      s.prepMark.listAll(),
      s.libraryItem.listAll(),
      s.prepSession.listAll(),
      s.asset.listAll(),
      s.ttsSegment.listAll(),
      s.subscription.get(),
      s.creditLedger.listAll(),
      s.generation.listAll(),
      s.feedSource.listAll(),
      s.feedItem.listAll(),
      s.scanRun.listAll(),
      s.companyAlias.listAll(),
      s.message.listAll(),
      s.speakCheck.listForExport(),
      s.debrief.listAll(),
      s.debriefSuggestion.listAll(),
      s.askedQuestion.listAll(),
    ]);

  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: now.toISOString(),
    account: { email: account.email, name: account.name, createdAt: account.createdAt.toISOString() },
    profile: profile
      ? {
          headline: profile.headline,
          timezone: profile.timezone,
          resumeMd: profile.resumeMd,
          me: parseMe(profile.me),
          searchStartedOn: profile.searchStartedOn,
          preferences: parsePreferences(profile.preferences),
          feed: parseFeedSettings(profile.feed),
          // Stored, not resolved: a pack that is not installed still reads as itself.
          pack: { id: profile.packId, version: profile.packVersion },
          updatedAt: profile.updatedAt.toISOString(),
        }
      : null,
    companies: withoutUserId(companies),
    opportunities: withoutUserId(opportunities),
    stages: withoutUserId(stages),
    people: withoutUserId(people),
    opportunityPeople: withoutUserId(opportunityPeople),
    events: withoutUserId(events),
    artifacts: withoutUserId(artifacts),
    prepQuestions: withoutUserId(prepQuestions),
    prepMarks: withoutUserId(prepMarks),
    libraryItems: withoutUserId(libraryItems),
    prepSessions: withoutUserId(prepSessions),
    // Metadata only: the table holds a storage key, a size and a hash, never the audio.
    assets: withoutUserId(assets),
    ttsSegments: withoutUserId(ttsSegments),
    // The plan as it stands, without the payment provider's ids. Null on a copy
    // that never made one (self-hosted, or an account from before credits).
    subscription: subscription
      ? {
          plan: subscription.plan,
          status: subscription.status,
          trialEndsAt: subscription.trialEndsAt,
          currentPeriodStart: subscription.currentPeriodStart,
          currentPeriodEnd: subscription.currentPeriodEnd,
          cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
          graceEndsAt: subscription.graceEndsAt,
        }
      : null,
    creditLedger: withoutUserId(creditLedger),
    // Feed: what the user tracks, every role found (with its posting text and score) and the scan history.
    feedSources: withoutUserId(feedSources),
    feedItems: withoutUserId(feedItems),
    scanRuns: withoutUserId(scanRuns),
    // Old and merged names of the user's companies (Milestone 24).
    companyAliases: withoutUserId(companyAliases),
    messages: withoutUserId(messages),
    // Which Say it out loud lines have a clean take (version 6). The lines
    // themselves are rebuilt from the speaking sheets and banks above.
    speakChecks,
    // Debriefs, the changes proposed from them and the questions recorded as asked (version 8).
    debriefs: withoutUserId(debriefs),
    debriefSuggestions: withoutUserId(debriefSuggestions),
    askedQuestions: withoutUserId(askedQuestions),
    // Metadata of every model run: never the stored draft and never the inputs.
    generations: generations.map((g) => ({
      id: g.id,
      task: g.task,
      status: g.status,
      credits: g.credits,
      modelId: g.modelId,
      inputTokens: g.inputTokens,
      outputTokens: g.outputTokens,
      ms: g.ms,
      errorCode: g.errorCode,
      warnings: g.warnings,
      startedAt: g.startedAt,
      finishedAt: g.finishedAt,
      artifactKey: g.artifactKey,
      retryOf: g.retryOf,
    })),
    apiTokens: apiTokens.map((t) => ({
      name: t.name,
      prefix: t.prefix,
      createdAt: t.createdAt,
      lastUsedAt: t.lastUsedAt,
      revokedAt: t.revokedAt,
    })),
  };
}

export type ExportDocument = Awaited<ReturnType<typeof collectExport>>;

export function exportFileName(now: Date): string {
  return `jobsmith-export-${now.toISOString().slice(0, 10)}.json`;
}
