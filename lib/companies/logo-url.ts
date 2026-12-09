import { demoLogoFor } from "@/lib/demo/logos";

// The address a browser loads a company logo from: the user-scoped asset route.
// Kept apart from logo.ts, which imports node:crypto, so client components can use it.
export function logoUrl(assetId: string | null | undefined): string | null {
  return assetId ? `/api/assets/${assetId}` : null;
}

/**
 * The logo to show for a company: the user's upload, else the sample logo of
 * a demo company (lib/demo/logos.ts), else null and the initials show.
 */
export function companyLogoUrl(company: { logoAssetId?: string | null; domain?: string | null }): string | null {
  return logoUrl(company.logoAssetId) ?? demoLogoFor(company.domain);
}
