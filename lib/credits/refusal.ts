import { QUOTA_MESSAGE } from "@/lib/quota/messages";
import type { MeterError } from "./meter";

export type RefusalCode = MeterError | "quota_storage";

export type RefusalContext = {
  // LEGAL_CONTACT_EMAIL, passed in so a suspended account knows where to write.
  contactEmail?: string | null;
  // The plan's daily credit limit, for cap_day.
  dailyCap?: number | null;
};

export const CAP_GLOBAL_MESSAGE = "Writing is paused for everyone until 00:00 UTC";

/**
 * Plain sentences for every reason a metered or storage-adding action says no.
 * Each says what happened and how to continue; none has an exclamation mark.
 */
export function refusalMessage(code: RefusalCode, context: RefusalContext = {}): string {
  switch (code) {
    case "no_credits":
      return "You are out of credits. Upgrade or wait for your credits to renew, then try again.";
    case "cap_task_day":
      return "You have reached today's limit for this kind of document. Try again tomorrow.";
    case "cap_day":
      return context.dailyCap
        ? `You have reached today's limit of ${context.dailyCap} credits. Try again tomorrow.`
        : "You have reached today's limit. Try again tomorrow.";
    case "cap_global":
      return CAP_GLOBAL_MESSAGE;
    case "suspended":
      return context.contactEmail
        ? `Writing is paused for this account. Write to ${context.contactEmail} to continue.`
        : "Writing is paused for this account. Contact support to continue.";
    case "quota_storage":
      return QUOTA_MESSAGE;
  }
}
