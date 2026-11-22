import type { VercelConfig } from "@vercel/config/v1";

export const config: VercelConfig = {
  buildCommand: "pnpm db:migrate && pnpm build",
  framework: "nextjs",
  // The maintenance tick. The route answers 404 until CRON_SECRET is set, so a
  // copy that is not hosted ignores it. Vercel sends the secret as a bearer.
  crons: [{ path: "/api/jobs/tick", schedule: "*/15 * * * *" }],
};
