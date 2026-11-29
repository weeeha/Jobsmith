// Pure, client-safe: which documents can be refreshed and who is offered it.
// lib/research/refresh.ts re-exports the list; this file imports nothing from
// the database.
import { ARTIFACT_KEYS } from "@/lib/generate/values";

export const REFRESH_KINDS = ["research", "fit_brief", "people_notes"] as const;
export type RefreshKind = (typeof REFRESH_KINDS)[number];

export function isRefreshKind(kind: string): kind is RefreshKind {
  return (REFRESH_KINDS as readonly string[]).includes(kind);
}

/** Refresh is offered on the latest version of a research kind, and nowhere else. */
export function refreshOffered(doc: { kind: string; latest: boolean }): boolean {
  return doc.latest && isRefreshKind(doc.kind);
}

/**
 * "Write a new version" is offered for the fit brief only: the document with
 * key "fit-brief", on its latest version, when an AI provider is set up.
 */
export function writeNewVersionOffered(doc: { kind: string; key: string; latest: boolean; aiOn: boolean }): boolean {
  return doc.aiOn && doc.latest && doc.kind === "fit_brief" && doc.key === ARTIFACT_KEYS.fit_brief;
}
