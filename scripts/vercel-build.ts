// The Vercel build command (vercel.ts): migrate only when
// buildMigrateDecision says so, then build. Each step's exit code stops the
// build on failure, the same as the `pnpm db:migrate && pnpm build` it replaces.
import { spawnSync } from "node:child_process";
import { buildMigrateDecision } from "../lib/deploy/build-migrate";

function run(args: string[]): void {
  const result = spawnSync("pnpm", args, { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const decision = buildMigrateDecision(process.env);
console.log(`[vercel-build] ${decision.reason}`);
if (decision.migrate) run(["db:migrate"]);
run(["build"]);
