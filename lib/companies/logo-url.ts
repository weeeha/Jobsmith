// The address a browser loads a company logo from: the user-scoped asset route.
// Kept apart from logo.ts, which imports node:crypto, so client components can use it.
export function logoUrl(assetId: string | null | undefined): string | null {
  return assetId ? `/api/assets/${assetId}` : null;
}
