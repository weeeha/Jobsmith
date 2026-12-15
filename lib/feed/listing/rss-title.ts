import type { WorkMode } from "@/lib/pipeline/values";

const COLON_COMPANY_MAX = 60;
const TRAILING_REMOTE = /\s*[([]\s*remote\s*[)\]]\s*$/i;

export type SplitTitle = { companyName: string; roleTitle: string; workMode: WorkMode | null };

// Job feeds put the company in the title in one of two ways (spec 5.9):
// "Northwind Traders: Senior Product Designer" (company up to 60 characters before the colon)
// or "Senior Product Designer at Northwind Traders" (split on the last " at ").
// The colon rule wins. With no company in the title: the item's author, then the feed's title,
// then the host. An empty role comes back as "" so the caller skips the item.
export function splitTitle(
  title: string,
  fallback: { author: string | null; feedTitle: string | null; host: string },
): SplitTitle {
  let text = title.replace(/\s+/g, " ").trim();
  let workMode: WorkMode | null = null;
  if (TRAILING_REMOTE.test(text)) {
    workMode = "remote";
    text = text.replace(TRAILING_REMOTE, "").trim();
  }
  const fallbackCompany = fallback.author?.trim() || fallback.feedTitle?.trim() || fallback.host;

  const colon = text.indexOf(":");
  if (colon > 0) {
    const company = text.slice(0, colon).trim();
    const role = text.slice(colon + 1).trim();
    if (company.length > 0 && company.length <= COLON_COMPANY_MAX && role.length > 0) {
      return { companyName: company, roleTitle: role, workMode };
    }
  }
  const at = text.toLowerCase().lastIndexOf(" at ");
  if (at > 0) {
    const role = text.slice(0, at).trim();
    const company = text.slice(at + 4).trim();
    if (role.length > 0 && company.length > 0) return { companyName: company, roleTitle: role, workMode };
  }
  return { companyName: fallbackCompany, roleTitle: text, workMode };
}
