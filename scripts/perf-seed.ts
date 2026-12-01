import { auth } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { placeOpportunity } from "@/lib/pipeline/place";
import { STAGE_KIND_LIST } from "@/lib/pipeline/kinds";

// One account with 60 active jobs spread over the seven board columns, so the
// perf project measures a board of a realistic size. Every name is fictional.
// PERF_EMAIL and PERF_PASSWORD name the account; the defaults are for a CI
// runner and a local database that holds nothing else.
//
// The Listen bank (one 40-question bank with clips from the fake TTS driver)
// is not seeded here: it waits for prep milestone 7, with the Listen row.
export const PERF_EMAIL = process.env.PERF_EMAIL ?? "perf@example.com";
export const PERF_PASSWORD = process.env.PERF_PASSWORD ?? "perf-account-password-0123";
const JOBS = 60;
const ROLES = ["Product Designer", "Senior Product Designer", "Design Lead", "Staff Product Designer", "Design Systems Designer"];

async function main() {
  const result = await auth.api.signUpEmail({
    body: { email: PERF_EMAIL, password: PERF_PASSWORD, name: "Perf account" },
    headers: process.env.SETUP_TOKEN ? { "x-setup-token": process.env.SETUP_TOKEN } : undefined,
  });
  const s = scoped(getDb(), result.user.id);

  for (let i = 0; i < JOBS; i += 1) {
    const created = await createOpportunity(s, {
      companyName: `Perf Company ${String((i % 24) + 1).padStart(2, "0")}`,
      roleTitle: `${ROLES[i % ROLES.length]} ${i + 1}`,
      location: "Remote",
      workMode: "remote",
    });
    if (!created.ok) throw new Error(`perf-seed: create ${i} failed: ${created.code}`);
    const kind = STAGE_KIND_LIST[i % STAGE_KIND_LIST.length];
    const placed = await placeOpportunity(s, created.data.id, kind);
    if (!placed.ok) throw new Error(`perf-seed: place ${i} in ${kind} failed: ${placed.code}`);
  }
  console.log(`perf-seed: ${JOBS} jobs for ${PERF_EMAIL}`);
}

// getDb() keeps a pooled connection open; exit explicitly on both paths.
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
