import { formatDocRef, type DocRef } from "@/lib/artifacts/tabs";
import type { ArtifactTab } from "@/lib/artifacts/kinds";

// Where a person lands after carrying edits: the document on its tab of the
// job page. Milestone 21's `documentHrefForJob` and `documentHrefForCompany`
// replace this when that milestone merges.
export function jobDocumentHref(slug: string, ref: DocRef, tab: ArtifactTab): string {
  return `/jobs/${slug}?tab=${tab}&doc=${formatDocRef(ref)}`;
}

export function companyDocumentHref(companyId: string, key: string): string {
  return `/companies/${companyId}?doc=${formatDocRef({ scope: "company", key })}`;
}
