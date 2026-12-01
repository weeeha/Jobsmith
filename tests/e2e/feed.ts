import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Pool } from "pg";

const run = promisify(execFile);

// Test-only: change a source's rows behind the app's back so a spec can reach a health state
// or a due time without waiting. Same local-database rule as tests/e2e/db.ts.
function localPool(): Pool {
  if (!process.env.DATABASE_URL) {
    try {
      process.loadEnvFile(".env");
    } catch {
      // No .env: fall through to the local default below.
    }
  }
  const connectionString = process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/jobsmith";
  const host = new URL(connectionString).hostname;
  if (host !== "localhost" && host !== "127.0.0.1") throw new Error(`Refusing to touch a non-local database host: ${host}.`);
  return new Pool({ connectionString });
}

async function withPool<T>(fn: (pool: Pool) => Promise<T>): Promise<T> {
  const pool = localPool();
  try {
    return await fn(pool);
  } finally {
    await pool.end();
  }
}

const SOURCE_OF = `(select s.id from feed_source s join company c on c.id = s.company_id where c.name = $1)`;

/** Sets a tracked company's source to a health state (and its error code), as a run of failures would. */
export async function setSourceHealth(companyName: string, health: "ok" | "warning" | "failing" | "unsupported", errorCode: string | null = null) {
  await withPool((pool) =>
    pool.query(`update feed_source set health = $2, error_code = $3, consecutive_failures = $4 where id = ${SOURCE_OF}`, [
      companyName,
      health,
      errorCode,
      health === "failing" ? 3 : health === "warning" ? 1 : 0,
    ]),
  );
}

/** Moves every scan run of a company's source back by 11 minutes, so Check now is allowed again. */
export async function backdateScans(companyName: string) {
  await withPool((pool) =>
    pool.query(`update scan_run set started_at = started_at - interval '11 minutes' where source_id = ${SOURCE_OF}`, [companyName]),
  );
}

/** Makes a company's source due now. */
export async function makeSourceDue(companyName: string) {
  await withPool((pool) => pool.query(`update feed_source set next_scan_at = now() - interval '1 minute', lease_until = null where id = ${SOURCE_OF}`, [companyName]));
}

/** Runs `pnpm feed:scan` with the same fixture environment as the server; resolves with its output. */
export async function runFeedScan(args: string[]): Promise<{ stdout: string; stderr: string }> {
  return run("pnpm", ["feed:scan", ...args], {
    env: { ...process.env, FEED_FETCH: "fixtures", FEED_FIXTURES: "tests/fixtures/feed/manifest.json" },
    timeout: 120_000,
  });
}
