import { Pool } from "pg";

// A test-only way to change rows behind the app's back, for the specs that
// check a safety net. DATABASE_URL is the one the suite's own reset-db used.
function localPool(): Pool {
  // Playwright does not read .env; the app and the reset script do, so read it
  // the same way when the shell did not set DATABASE_URL.
  if (!process.env.DATABASE_URL) {
    try {
      process.loadEnvFile(".env");
    } catch {
      // No .env: fall through to the local default below.
    }
  }
  const connectionString = process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/jobsmith";
  const host = new URL(connectionString).hostname;
  if (host !== "localhost" && host !== "127.0.0.1") {
    throw new Error(`Refusing to touch a non-local database host: ${host}.`);
  }
  return new Pool({ connectionString });
}

/** The company id of a job, for a page whose URL holds it but no link shows it. */
export async function companyIdOfJob(slug: string): Promise<string> {
  const pool = localPool();
  try {
    const result = await pool.query("select company_id from opportunity where slug = $1", [slug]);
    const id = result.rows[0]?.company_id;
    if (typeof id !== "string") throw new Error(`No job with slug ${slug}.`);
    return id;
  } finally {
    await pool.end();
  }
}

export async function deleteQuestionRows(slug: string): Promise<number> {
  const pool = localPool();
  try {
    const result = await pool.query(
      "delete from prep_question where opportunity_id in (select id from opportunity where slug = $1)",
      [slug],
    );
    return result.rowCount ?? 0;
  } finally {
    await pool.end();
  }
}

// A second account with one asset of its own, written behind the app's back, so a
// spec can ask the asset route for a real id that belongs to someone else. The
// object is not stored: the route must answer 404 before it ever looks.
export async function insertOtherUsersAsset(): Promise<string> {
  const pool = localPool();
  try {
    await pool.query(
      `insert into "user" (id, name, email) values ('e2e-other-user', 'Other', 'e2e-other@example.com')
       on conflict (id) do nothing`,
    );
    const key = `e2e-other/${crypto.randomUUID()}.mp3`;
    const result = await pool.query(
      `insert into asset (user_id, kind, storage_key, content_type, bytes, sha256)
       values ('e2e-other-user', 'tts_segment', $1, 'audio/mpeg', 10, 'e2e-not-a-real-hash') returning id`,
      [key],
    );
    return result.rows[0].id as string;
  } finally {
    await pool.end();
  }
}

export type OwnerProfile = { me: unknown; resumeMd: string | null };

/** The owner account's Me document and resume, as stored. A missing profile row reads as an empty one. */
export async function readOwnerProfile(email: string): Promise<OwnerProfile> {
  const pool = localPool();
  try {
    const result = await pool.query(
      `select p.me, p.resume_md from "user" u left join profile p on p.user_id = u.id where u.email = $1`,
      [email],
    );
    if (result.rows.length === 0) throw new Error(`No account with email ${email}.`);
    return { me: result.rows[0].me ?? {}, resumeMd: result.rows[0].resume_md ?? null };
  } finally {
    await pool.end();
  }
}

/** Sets the owner account's Me document and resume behind the app's back, so a spec starts from a known profile. */
export async function writeOwnerProfile(email: string, values: OwnerProfile): Promise<void> {
  const pool = localPool();
  try {
    const result = await pool.query(
      `insert into profile (user_id, me, resume_md)
       select id, $2::jsonb, $3 from "user" where email = $1
       on conflict (user_id) do update set me = excluded.me, resume_md = excluded.resume_md, updated_at = now()`,
      [email, JSON.stringify(values.me), values.resumeMd],
    );
    if (result.rowCount === 0) throw new Error(`No account with email ${email}.`);
  } finally {
    await pool.end();
  }
}

/**
 * Empties what Strengths and gaps reads besides the profile: the owner's prep marks and the fit scores
 * on their jobs. For the Me specs, which run last and need the three blocks to start from nothing.
 */
export async function clearStrengthsData(email: string): Promise<void> {
  const pool = localPool();
  try {
    await pool.query(`delete from prep_mark where user_id = (select id from "user" where email = $1)`, [email]);
    await pool.query(`update opportunity set fit = null where user_id = (select id from "user" where email = $1)`, [email]);
  } finally {
    await pool.end();
  }
}

/** The newest debrief of a job, for one a push made without a stage: no Prep tab row links it yet. */
export async function latestDebriefIdOfJob(slug: string): Promise<string> {
  const pool = localPool();
  try {
    const result = await pool.query(
      "select d.id from debrief d join opportunity o on o.id = d.opportunity_id where o.slug = $1 order by d.created_at desc limit 1",
      [slug],
    );
    const id = result.rows[0]?.id;
    if (typeof id !== "string") throw new Error(`No debrief on job ${slug}.`);
    return id;
  } finally {
    await pool.end();
  }
}

/** The newest Feed role of the shared account, or null before any scan has filled the Feed. */
export async function latestFeedItemId(email: string): Promise<string | null> {
  const pool = localPool();
  try {
    const result = await pool.query(
      'select f.id from feed_item f join "user" u on u.id = f.user_id where u.email = $1 order by f.first_seen_at desc limit 1',
      [email],
    );
    const id = result.rows[0]?.id;
    return typeof id === "string" ? id : null;
  } finally {
    await pool.end();
  }
}
