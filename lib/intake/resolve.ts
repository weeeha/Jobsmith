import { matchAtsUrl } from "./ats/match";
import { fetchAtsPosting } from "./ats";
import { readablePage, type ReadablePage } from "./readable";
import {
  isLoginWalled,
  needsReviewFor,
  MIN_POSTING_TEXT,
  type Extraction,
  type PostingFields,
  type Via,
  type AtsVendor,
  type NeedsTextReason,
} from "./values";
import type { GuardedFetch, FetchFailure } from "./fetch-guard";
import type { AtsRegion } from "@/lib/pipeline/values";
import { extractPosting, type ExtractOutcome } from "@/lib/ai/extract-posting";
import type { AiDriver } from "@/lib/ai/driver";
import type { Db } from "@/lib/db/client";
import type { Meter, MeterError } from "@/lib/credits/meter";
import { refundFor, reserveFor } from "@/lib/credits/metered";

export type ResolvedPosting = {
  source: "url" | "text";
  via: Via;
  sourceUrl: string | null;
  bodyMd: string;
  fields: PostingFields;
  extraction: Extraction;
  needsReview: boolean;
  ats: { kind: AtsVendor; org: string; region: AtsRegion } | null;
  // Set when the model was not called because credits ran out or a limit hit:
  // the posting then reads as if the driver were off.
  aiRefusal?: MeterError | null;
};

export type ResolveOutcome =
  | { kind: "resolved"; posting: ResolvedPosting; fetchFailure: FetchFailure | null }
  | { kind: "needs_text"; reason: NeedsTextReason; fetchFailure: FetchFailure | null };

export type ResolveDeps = {
  fetch: GuardedFetch;
  ai: AiDriver | null;
  signal?: AbortSignal;
  // A model call reserves one credit first when both are set; with neither the
  // call is free, as on a self-hosted copy.
  meter?: Meter;
  db?: Db;
  now?: () => Date;
};

// One posting extraction, paid for by the user's credits. A refusal answers as
// if the driver were off (the person types company and role); a failed call is
// refunded, an incomplete answer is not (the model did answer).
async function extractMetered(
  deps: ResolveDeps,
  userId: string,
  text: string,
  kind: "plain" | "markdown",
  addendum: string | undefined,
): Promise<{ outcome: ExtractOutcome; aiRefusal: MeterError | null }> {
  const now = deps.now?.() ?? new Date();
  if (deps.ai === null) return { outcome: await extractPosting(null, text, kind, { userId, addendum }), aiRefusal: null };
  const reserved = await reserveFor(deps, { userId, task: "extract_posting", now });
  if (reserved.kind === "refused") {
    return { outcome: await extractPosting(null, text, kind, { userId, addendum }), aiRefusal: reserved.code };
  }
  let outcome: ExtractOutcome;
  try {
    outcome = await extractPosting(deps.ai, text, kind, { userId, addendum });
  } catch (error) {
    await refundFor(deps, reserved.reservation, { userId, now });
    throw error;
  }
  if (outcome.status === "ai_failed") await refundFor(deps, reserved.reservation, { userId, now });
  return { outcome, aiRefusal: null };
}

export function needsTextReasonFor(failure: FetchFailure | "unreadable"): NeedsTextReason {
  switch (failure) {
    case "invalid_url":
    case "blocked_scheme":
    case "blocked_port":
    case "blocked_address":
      return "blocked";
    case "timeout":
      return "timeout";
    case "too_large":
      return "too_large";
    case "not_found":
      return "not_found";
    case "unsupported_type":
    case "unreadable":
      return "unreadable";
    default:
      return "fetch_failed";
  }
}

async function resolveFromText(
  text: string,
  url: string | null,
  userId: string,
  addendum: string | undefined,
  deps: ResolveDeps,
  fetchFailure: FetchFailure | null,
): Promise<ResolveOutcome> {
  const { outcome, aiRefusal } = await extractMetered(deps, userId, text, "plain", addendum);
  const extraction: Extraction = outcome.status === "extracted" ? "ai" : outcome.status;
  const posting: ResolvedPosting = {
    source: "text",
    via: "text",
    sourceUrl: url,
    bodyMd: outcome.bodyMd,
    fields: outcome.fields,
    extraction,
    needsReview: needsReviewFor(extraction),
    ats: null,
    aiRefusal,
  };
  return { kind: "resolved", posting, fetchFailure };
}

export async function resolvePosting(
  input: { url?: string; text?: string; userId: string; addendum?: string },
  deps: ResolveDeps,
): Promise<ResolveOutcome> {
  const { url, text, userId, addendum } = input;

  if (url) {
    const ref = matchAtsUrl(url);
    if (ref) {
      const atsResult = await fetchAtsPosting(ref, deps.fetch, deps.signal);
      if (atsResult.ok) {
        const p = atsResult.data;
        const posting: ResolvedPosting = {
          source: "url",
          via: ref.kind,
          sourceUrl: url,
          bodyMd: p.bodyMd,
          fields: {
            companyName: p.companyName,
            roleTitle: p.roleTitle,
            location: p.location,
            workMode: p.workMode,
            compMin: null,
            compMax: null,
            compCurrency: null,
          },
          extraction: "ats",
          needsReview: false,
          ats: { kind: ref.kind, org: ref.org, region: ref.region },
        };
        return { kind: "resolved", posting, fetchFailure: null };
      }
      // The known trap: "unreadable" is not a FetchFailure (it means the
      // vendor's JSON was unparseable or its shape had no title - no
      // network failure happened), so it never appears in fetchFailure.
      const code = atsResult.code;
      const reason = needsTextReasonFor(code);
      const fetchFailure = code === "unreadable" ? null : code;
      if (text) {
        return resolveFromText(text, url, userId, addendum, deps, fetchFailure);
      }
      return { kind: "needs_text", reason, fetchFailure };
    }
  }

  if (text) {
    return resolveFromText(text, url ?? null, userId, addendum, deps, null);
  }

  // A non-ATS link, alone (an ATS link with no text already returned above;
  // text alone already returned above; url is therefore defined here).
  const parsed = new URL(url!);
  if (isLoginWalled(parsed)) {
    return { kind: "needs_text", reason: "login_required", fetchFailure: null };
  }
  const pageResult = await deps.fetch(url!, { accept: "html", signal: deps.signal });
  if (!pageResult.ok) {
    return { kind: "needs_text", reason: needsTextReasonFor(pageResult.code), fetchFailure: pageResult.code };
  }
  // Deep enough nesting in the fetched page can overflow the stack inside
  // linkedom or turndown; by this point `text` is never set (the branch
  // above already returned through it when it was), so there is nothing to
  // fall back to except asking for the pasted text.
  let page: ReadablePage;
  try {
    page = readablePage(pageResult.data.body);
  } catch {
    return { kind: "needs_text", reason: "unreadable", fetchFailure: null };
  }
  const jsonLdHasCompanyAndRole = Boolean(page.jsonLd?.companyName && page.jsonLd?.roleTitle);
  if (jsonLdHasCompanyAndRole && page.textLength >= MIN_POSTING_TEXT) {
    const posting: ResolvedPosting = {
      source: "url",
      via: "page",
      sourceUrl: url!,
      bodyMd: page.bodyMd,
      fields: {
        companyName: page.jsonLd!.companyName,
        roleTitle: page.jsonLd!.roleTitle,
        location: page.jsonLd!.location,
        workMode: page.jsonLd!.workMode,
        compMin: null,
        compMax: null,
        compCurrency: null,
      },
      extraction: "json_ld",
      needsReview: false,
      ats: null,
    };
    return { kind: "resolved", posting, fetchFailure: null };
  }
  if (page.textLength < MIN_POSTING_TEXT) {
    return { kind: "needs_text", reason: "too_short", fetchFailure: null };
  }

  const { outcome, aiRefusal } = await extractMetered(deps, userId, page.bodyMd, "markdown", addendum);
  const fields: PostingFields = {
    companyName: page.jsonLd?.companyName ?? outcome.fields.companyName,
    roleTitle: page.jsonLd?.roleTitle ?? outcome.fields.roleTitle,
    location: page.jsonLd?.location ?? outcome.fields.location,
    workMode: page.jsonLd?.workMode ?? outcome.fields.workMode,
    compMin: outcome.fields.compMin,
    compMax: outcome.fields.compMax,
    compCurrency: outcome.fields.compCurrency,
  };
  const extraction: Extraction =
    outcome.status === "extracted" || (outcome.status === "ai_incomplete" && Boolean(fields.companyName) && Boolean(fields.roleTitle))
      ? "ai"
      : outcome.status;
  const posting: ResolvedPosting = {
    source: "url",
    via: "page",
    sourceUrl: url!,
    bodyMd: outcome.bodyMd,
    fields,
    extraction,
    needsReview: needsReviewFor(extraction),
    ats: null,
    aiRefusal,
  };
  return { kind: "resolved", posting, fetchFailure: null };
}
