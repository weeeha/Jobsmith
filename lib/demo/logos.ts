// Sample logos for demo companies, so the demo shows what an uploaded logo
// looks like. Original marks drawn for these fictional companies, served from
// public/demo-logos. Keyed by the demo's `.example` domain (a reserved name no
// real company has), so a user's own company never picks one up by sharing a
// name. The other demo companies keep their initials, which shows the fallback.
// No imports: client components read this through lib/companies/logo-url.ts.
export const DEMO_LOGOS: Readonly<Record<string, string>> = {
  "acme-robotics.example": "/demo-logos/acme-robotics.svg",
  "lumen-health.example": "/demo-logos/lumen-health.svg",
  "northwind-labs.example": "/demo-logos/northwind-labs.svg",
};

/** The sample logo for a demo company's domain, or null for any other domain. */
export function demoLogoFor(domain: string | null | undefined): string | null {
  if (!domain) return null;
  return DEMO_LOGOS[domain.trim().toLowerCase()] ?? null;
}
