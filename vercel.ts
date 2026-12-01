import type { VercelConfig } from "@vercel/config/v1";

export const config: VercelConfig = {
  // Migrates on Production builds only (or with MIGRATE_ON_BUILD=true), so a
  // preview sharing Production's database cannot change its schema. See
  // lib/deploy/build-migrate.ts.
  buildCommand: "tsx scripts/vercel-build.ts",
  framework: "nextjs",
  // The maintenance tick. The route answers 404 until CRON_SECRET is set, so a
  // copy that is not hosted ignores it. Vercel sends the secret as a bearer.
  // Once a day at 09:00 UTC: Vercel Hobby refuses a deploy with a cron more
  // often than daily. On a plan that allows it, "*/15 * * * *" is the design.
  crons: [{ path: "/api/jobs/tick", schedule: "0 9 * * *" }],
};
