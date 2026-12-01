// Creates the hosted suite's database when it is missing, then resets and
// migrates it, and empties the fake outbox and the clip folder of the last run.
async function globalSetup() {
  const { execSync } = await import("node:child_process");
  const { rm } = await import("node:fs/promises");
  const { Pool } = await import("pg");

  const target = process.env.HOSTED_E2E_DATABASE_URL;
  if (!target) throw new Error("HOSTED_E2E_DATABASE_URL is set by playwright.hosted.config.ts.");
  const url = new URL(target);
  const name = url.pathname.slice(1);
  if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new Error(`Refusing to touch a non-local database host: ${url.hostname}.`);
  }
  if (!/^[a-z0-9_]+$/.test(name)) throw new Error("The hosted test database name must be plain.");

  const admin = new URL(target);
  admin.pathname = "/postgres";
  const pool = new Pool({ connectionString: admin.toString() });
  try {
    const found = await pool.query("select 1 from pg_database where datname = $1", [name]);
    if (found.rowCount === 0) await pool.query(`create database ${name}`);
  } finally {
    await pool.end();
  }

  await rm(".jobsmith/e2e-outbox", { recursive: true, force: true });
  await rm(".jobsmith/e2e-billing", { recursive: true, force: true });
  await rm(".data/e2e-hosted-storage", { recursive: true, force: true });
  execSync("pnpm reset-db", {
    stdio: "inherit",
    env: { ...process.env, ALLOW_DB_RESET: "true", DATABASE_URL: target },
  });
}

export default globalSetup;
