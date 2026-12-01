// The profile a demo account starts with. Demo copies skip onboarding, so the
// row is marked onboarded at creation.
export function demoProfileValues(now: Date): {
  headline: string;
  resumeMd: string;
  onboardedAt: Date;
} {
  return {
    headline: "Product designer exploring new roles",
    resumeMd:
      "# Demo resume\n\nFictional data. This demo copy and everything in it is deleted after 24 hours.",
    onboardedAt: now,
  };
}
