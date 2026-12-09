import type { Db } from "../client";
import { profileQueries } from "./profile";
import { companyQueries } from "./company";
import { companyAliasQueries } from "./company-alias";
import { messageQueries } from "./message";
import { opportunityQueries } from "./opportunity";
import { stageQueries } from "./stage";
import { personQueries } from "./person";
import { opportunityPersonQueries } from "./opportunity-person";
import { eventQueries } from "./event";
import { artifactQueries } from "./artifact";
import { apiTokenQueries } from "./api-token";
import { prepQuestionQueries } from "./prep-question";
import { prepMarkQueries } from "./prep-mark";
import { speakItemQueries } from "./speak-item";
import { speakCheckQueries } from "./speak-check";
import { prepSessionQueries } from "./prep-session";
import { libraryItemQueries } from "./library-item";
import { assetQueries } from "./asset";
import { ttsSegmentQueries } from "./tts-segment";
import { generationQueries } from "./generation";
import { subscriptionQueries } from "./subscription";
import { creditAccountQueries } from "./credit-account";
import { creditLedgerQueries } from "./credit-ledger";
import { feedSourceQueries } from "./feed-source";
import { feedItemQueries } from "./feed-item";
import { scanRunQueries } from "./scan-run";
import { notificationQueries } from "./notification";
import { notificationDeliveryQueries } from "./notification-delivery";
import { telegramLinkQueries } from "./telegram-link";
import { notifyChannelQueries } from "./notify-channel";
import { debriefQueries } from "./debrief";
import { debriefSuggestionQueries } from "./debrief-suggestion";
import { askedQuestionQueries } from "./asked-question";
import { getDb } from "../client";

export * from "./strip";
export * from "./profile";
export * from "./company";
export * from "./company-alias";
export * from "./message";
export * from "./speak-item";
export * from "./opportunity";
export * from "./stage";
export * from "./person";
export * from "./opportunity-person";
export * from "./event";
export * from "./artifact";
export * from "./api-token";
export * from "./prep-question";
export * from "./prep-mark";
export * from "./prep-session";
export * from "./library-item";
export * from "./asset";
export * from "./tts-segment";
export * from "./generation";
export * from "./subscription";
export * from "./credit-account";
export * from "./credit-ledger";
export * from "./feed-source";
export * from "./feed-item";
export * from "./notification";
export * from "./notification-delivery";
export * from "./telegram-link";
export * from "./notify-channel";
export * from "./scan-run";
export * from "./debrief";
export * from "./debrief-suggestion";
export * from "./asked-question";

// Declared explicitly rather than as `ReturnType<typeof scoped>`. That
// inferred form is circular: `scoped`'s own `transaction` method takes a
// callback parameter typed `Scoped`, so inferring `scoped`'s return type
// requires already knowing `Scoped`. TypeScript does not always surface this
// as a hard circularity error; in some importing files it silently widens
// property access off a `Scoped`-typed value to `any` instead, which only
// shows up downstream as an unrelated `noImplicitAny` error (for example an
// array `.map()` callback losing its inferred parameter type), and whether a
// given file trips it depends on unrelated compilation-order effects. Writing
// the shape out by hand and annotating `scoped`'s return type with it removes
// the circularity: a named type that refers to itself inside one of its own
// method signatures (as `transaction` does here) is an ordinary recursive
// type, not a self-referential inference.
export type Scoped = {
  userId: string;
  // The handle this scope runs on: the pool, or the transaction handle inside
  // `transaction`. A credit reservation must run on the same handle as the row it
  // pays for, so lib/ code passes it on. app/ and components/ never import the client.
  readonly db: Db;
  transaction<T>(fn: (tx: Scoped) => Promise<T>): Promise<T>;
  profile: ReturnType<typeof profileQueries>;
  company: ReturnType<typeof companyQueries>;
  companyAlias: ReturnType<typeof companyAliasQueries>;
  message: ReturnType<typeof messageQueries>;
  opportunity: ReturnType<typeof opportunityQueries>;
  stage: ReturnType<typeof stageQueries>;
  person: ReturnType<typeof personQueries>;
  opportunityPerson: ReturnType<typeof opportunityPersonQueries>;
  event: ReturnType<typeof eventQueries>;
  artifact: ReturnType<typeof artifactQueries>;
  apiToken: ReturnType<typeof apiTokenQueries>;
  prepQuestion: ReturnType<typeof prepQuestionQueries>;
  prepMark: ReturnType<typeof prepMarkQueries>;
  speakItem: ReturnType<typeof speakItemQueries>;
  speakCheck: ReturnType<typeof speakCheckQueries>;
  prepSession: ReturnType<typeof prepSessionQueries>;
  libraryItem: ReturnType<typeof libraryItemQueries>;
  asset: ReturnType<typeof assetQueries>;
  ttsSegment: ReturnType<typeof ttsSegmentQueries>;
  generation: ReturnType<typeof generationQueries>;
  subscription: ReturnType<typeof subscriptionQueries>;
  creditAccount: ReturnType<typeof creditAccountQueries>;
  creditLedger: ReturnType<typeof creditLedgerQueries>;
  feedSource: ReturnType<typeof feedSourceQueries>;
  feedItem: ReturnType<typeof feedItemQueries>;
  scanRun: ReturnType<typeof scanRunQueries>;
  notification: ReturnType<typeof notificationQueries>;
  notificationDelivery: ReturnType<typeof notificationDeliveryQueries>;
  telegramLink: ReturnType<typeof telegramLinkQueries>;
  notifyChannel: ReturnType<typeof notifyChannelQueries>;
  debrief: ReturnType<typeof debriefQueries>;
  debriefSuggestion: ReturnType<typeof debriefSuggestionQueries>;
  askedQuestion: ReturnType<typeof askedQuestionQueries>;
};

export function scoped(db: Db, userId: string): Scoped {
  return {
    userId,
    db,
    async transaction<T>(fn: (tx: Scoped) => Promise<T>): Promise<T> {
      return db.transaction((tx) => fn(scoped(tx, userId)));
    },
    profile: profileQueries(db, userId),
    company: companyQueries(db, userId),
    companyAlias: companyAliasQueries(db, userId),
    message: messageQueries(db, userId),
    opportunity: opportunityQueries(db, userId),
    stage: stageQueries(db, userId),
    person: personQueries(db, userId),
    opportunityPerson: opportunityPersonQueries(db, userId),
    event: eventQueries(db, userId),
    artifact: artifactQueries(db, userId),
    apiToken: apiTokenQueries(db, userId),
    prepQuestion: prepQuestionQueries(db, userId),
    prepMark: prepMarkQueries(db, userId),
    speakItem: speakItemQueries(db, userId),
    speakCheck: speakCheckQueries(db, userId),
    prepSession: prepSessionQueries(db, userId),
    libraryItem: libraryItemQueries(db, userId),
    asset: assetQueries(db, userId),
    ttsSegment: ttsSegmentQueries(db, userId),
    generation: generationQueries(db, userId),
    subscription: subscriptionQueries(db, userId),
    creditAccount: creditAccountQueries(db, userId),
    creditLedger: creditLedgerQueries(db, userId),
    feedSource: feedSourceQueries(db, userId),
    feedItem: feedItemQueries(db, userId),
    scanRun: scanRunQueries(db, userId),
    notification: notificationQueries(db, userId),
    notificationDelivery: notificationDeliveryQueries(db, userId),
    telegramLink: telegramLinkQueries(db, userId),
    notifyChannel: notifyChannelQueries(db, userId),
    debrief: debriefQueries(db, userId),
    debriefSuggestion: debriefSuggestionQueries(db, userId),
    askedQuestion: askedQuestionQueries(db, userId),
  };
}

export function scopedFor(userId: string): Scoped {
  return scoped(getDb(), userId);
}
