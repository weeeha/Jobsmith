// Whether a Vercel build should migrate the database before it builds.
//
// Production builds migrate, as before. Preview and development builds do not,
// because a preview that shares Production's DATABASE_URL would otherwise
// change the schema Production runs on before Production's code is ready for
// it. A preview with a database of its own opts in with MIGRATE_ON_BUILD=true.
// MIGRATE_ON_BUILD=false turns it off everywhere, Production included.
//
// VERCEL_ENV is a Vercel system variable, present during the build.

export type BuildMigrateDecision = { migrate: boolean; reason: string };

export function buildMigrateDecision(env: Record<string, string | undefined>): BuildMigrateDecision {
  const optIn = env.MIGRATE_ON_BUILD?.trim().toLowerCase();
  const vercelEnv = env.VERCEL_ENV?.trim() || "unset";

  if (optIn === "false") {
    return { migrate: false, reason: "MIGRATE_ON_BUILD=false, so this build does not migrate." };
  }
  if (optIn === "true") {
    return { migrate: true, reason: `MIGRATE_ON_BUILD=true, so this ${vercelEnv} build migrates.` };
  }
  if (vercelEnv === "production") {
    return { migrate: true, reason: "Production build, so it migrates." };
  }
  return {
    migrate: false,
    reason: `VERCEL_ENV is ${vercelEnv}, so this build does not migrate. Set MIGRATE_ON_BUILD=true on a preview that has its own database.`,
  };
}
