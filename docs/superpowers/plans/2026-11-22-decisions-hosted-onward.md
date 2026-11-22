This is a local integration base (branch `build/integration-all` and the branches stacked on it) and is never to be pushed.

# Decisions and postponed: hosted onward

Worktree `.claude/worktrees/all-in`. Port 3600, database `jobsmith_all_in_e2e` (see "Environment"). Unit and integration tests use PGlite.

## Environment

- Own install in the worktree (`pnpm install --frozen-lockfile`).
- Dev and e2e port: 3600. Test database: `jobsmith_all_in_e2e` on the colima Postgres at localhost:5432, created only when the first end-to-end run needs it.

## Base: merge conflicts and their resolutions

Base is `build/core-plus-compare` (`51a8e64`), then `build/selfhost-m35`, then `build/mcp-m30`, one merge commit each.

### Merge of build/selfhost-m35 (`b690090`)

- `.gitignore`, `next.config.ts`, `docs/superpowers/plans/2026-11-21-decisions-side-lanes.md`: kept both sides.
- `playwright.config.ts`: kept the core-stack project list and added `health` to the three `testMatch` lists that selfhost changed.
- `proxy.ts`: kept the core-stack matcher (manifest, sw.js, icons, offline) and added `api/health(?:/|$)`.
- `tests/unit/next-config.test.ts`: both files held a different test suite; one file now holds both (the selfhost standalone tests and the Prep header and build id tests).

### Merge of build/mcp-m30

- M30 split `lib/bridge/handlers.ts` into `auth.ts`, `log.ts`, `context-load.ts`, `push.ts`, `events.ts`. Took the M30 split and put Prep's and Packs' additions back into it:
  - `BridgeDeps` (now in `auth.ts`) gained the optional `audio` field; `handlers.ts` re-exports `authenticate`, `logBridgeError` and `BridgeDeps`, and exports `isValidSlugShape`, because `audio-handlers.ts` imports them from there.
  - `context-load.ts` now loads prep, library and the active pack for the context document, as the old inline code did.
  - `deps.ts` sets both `appUrl` and `audio`.
- `lib/bridge/wire.ts`, `lib/db/scoped/event.ts`, `cli/src/args.ts`, `cli/src/main.ts`, `tests/unit/cli-args.test.ts`, `tests/helpers/bridge-fetch.ts`: kept both sides (audio and mcp).
- `playwright.config.ts`: added `mcp` to the chromium and webkit lists.
- No migration came from M30, so none was regenerated and `event_kind_check` is unchanged.
- Six M30 integration tests called `defaultStages()` without the vocabulary argument that Packs added; they now pass `productDesignVocab()`.

### Fixes the merged base needed (not conflicts)

- `playwright.config.ts` `webServer`: core-stack had `PERF_RUN`, selfhost had `E2E_EXTERNAL_SERVER=1`; the condition now accepts either (selfhost's workflow test failed otherwise).
- `lib/tts/config.ts` and `lib/storage/config.ts` export `ENV_NAMES`, which selfhost's env inventory test requires of every parser module; the names were already in `.env.example` and `docs/self-hosting.md`.
- `proxy.ts` matcher also excludes `icon.svg` and `apple-icon.png`, which selfhost's no-session route table says must answer without a session.
- `README.md`: the "arrives with the self-hosting milestone" note is gone now that the guide exists.

### Base checks (run by the build session)

`pnpm typecheck` clean, `pnpm lint` clean, `pnpm test`: 366 files passed, 3 skipped; 3093 tests passed, 14 skipped.

## Decisions

### Hosted M11 (Accounts)
- Task 1: `Env.BILLING` holds only the provider name (`stripe`, `fake`, null), parsed in `lib/hosted/config.ts` as `parseBillingProvider`, because `lib/billing/config.ts` belongs to M15; M15 can move it. Reason: `features().billing` needs it now.
- Task 1: `Env.EMAIL` is a stub `{ provider }` until Task 3 replaces it with the parsed config. `CRON_SECRET` and `EMAIL_PROVIDER` are read in `lib/env.ts` so `ENV_NAMES` there lists them (inventory test).
- Task 1: `STORAGE_REQUIRED_WHEN_HOSTED = true` because `lib/storage` exists in this tree. `JOBSMITH_ALLOW_FAKE_DRIVERS` added to the inventory fixture's NOT_OPERATOR list (test-only switch).
- Task 2: migration is `0009_wet_rockslide.sql`. `deletion_job` also has `last_attempt_at`, because Task 14's retry rule needs the time of the last attempt. `deletion_job.user_id` has no foreign key, so the row outlives the user.
- Task 2: no scoped `getByEmailKey`. The one-live-account check reads across users, so it lives in `lib/auth/hosted-signup.ts` (Task 6) against the table, not in a scoped helper. `profile.upsert` now drops the four hosted columns; `setEmailKey`, `acceptTerms` and `touchLastSeen` are their only writers.
- Task 3: fake outbox files are named with the ISO time with `:` and `.` turned into `-` (colons break some file systems) and a strictly increasing millisecond, so file order equals send order. `EMAIL_FAKE_DIR` stays out of `ENV_NAMES` (it is on the inventory's NOT_OPERATOR list).
- Task 4: versions pinned exactly: nodemailer 10.6.1, resend 6.39.0, @types/nodemailer 8.0.2. The installed `resend` types have no per-message tracking option (open_tracking and click_tracking exist only on the Domain type), so tracking is a domain setting: templates carry plain links only.
- Task 5: `lib/auth/disposable-domains.txt` is a marked placeholder of 7 well-known throwaway domains, not the upstream list. `scripts/refresh-disposable.ts` refuses to overwrite with fewer than 1000 domains.
- Task 5: `takeToken` increments on every call, including refused ones, and answers `count <= max`; the window start does not move on a refusal, so a client that keeps hammering cannot extend its own block.
- Task 6: `lib/auth/index.ts` now only calls `buildAuth(deps)` from the new `lib/auth/build.ts`, so a test can build an auth object on PGlite with a fake email driver. `lib/email/links.ts` gained `linkOn(base, path, query)`; the auth build uses it with its own `appUrl`.
- Task 6: the reset mail links straight to `APP_URL/reset-password?token=...` (not the library's callback url), and a failed reset send is swallowed so an error cannot show that an address has an account. A failed verification send throws, so the sign-up action can say the email did not go out.
- Task 6: an address whose normalized key is taken gets the same body a new sign-up gets (a before hook returns a synthetic user with a fresh id) and a `signup_existing` mail, instead of an `address_taken` error, so direct HTTP calls cannot enumerate accounts. `checkHostedSignUp` still returns `address_taken` for callers that want the code.
- Task 7: `auth-shell` is hand-written at `components/auth/auth-shell.tsx` (registry fetch needs network). `lib/legal/version.ts` (`TERMS_VERSION`, placeholder "2026-11-21") is created here because the sign-up action stores acceptance; Task 9 keeps it.
- Task 7: server logic that needs the database client lives in `lib/auth/signup-runtime.ts` (app/ may not import `@/lib/db/client`). A signed-out visitor cannot be identified for a resend, so the verify-email page asks for the address again; limits are per account (`verify:<userId>:60s` and `:day`) and an unknown address gets counters under a hash of the address, so the answer is identical.
- Task 7: the sign-up server action applies the 3-per-hour limit itself with `takeToken` (key `signup:ip:<ip>` or `signup:ip:none`), because Better Auth's own limiter only runs on HTTP requests, not on in-process `auth.api` calls. Direct HTTP calls still hit the library's `/sign-up/email` rule. `BLOCKED_PATHS` in `return-to.ts` gained the three new signed-out pages.
- Task 8: the login page hides "Try the demo" whenever `features().hosted` is on (belt and braces; the boot already refuses HOSTED with DEMO_MODE). A 403 at sign-in reads "Verify your email first. The link is in the message we sent." The reset limits are 3 an hour per normalized address and 3 an hour per client address (or the shared `none` key), and a tripped limit is silent.
- Task 9: `ALLOWED_COOKIES` came from the installed better-auth (`dist/cookies/index.mjs`: session_token, session_data, account_data, dont_remember under the `better-auth.` prefix, plus the `__Secure-` form); a test reads that file and fails if the library adds a cookie. `processorRows` lists one row per configured processor plus the hosting line (so a copy with email, AI, voice and billing off lists the hosting line only), in the data map's four columns.
- Task 9: a value the operator has not set renders as `[not set by the operator]` on a non-strict run (preview, development); a strict hosted boot refuses to start without them. Both templates start with a DRAFT TEMPLATE line, and the terms mark plan names and prices as placeholders.
- Task 10: the gate is a client dialog (`role=alertdialog`, no close control, Accept focused, pointer dismissal off) that stays closed on `/settings`, `/settings/export` and `/api/auth/sign-out`, and offers Sign out and a link to Settings (where export and delete live). It blocks the UI, not server actions: the plan describes a dialog and no server-side refusal.
- Task 11: real client calls used: S3 `ListObjectsV2Command({ Bucket, Prefix, ContinuationToken })` and `DeleteObjectsCommand({ Bucket, Delete: { Objects, Quiet: true } })` in batches of 1000; Vercel Blob `list({ prefix, cursor, token, limit: 1000 })` and `del(string[], { token })`; local `readdir` walk and `rm(folder, { recursive: true })`. `BlobLike` gained `list` and `delMany` (kept `del` unchanged); two existing test fakes were updated for the wider interfaces. `deletePrefix` returns the count it listed; the local driver removes the whole folder, so a leftover temp file goes too.
- Task 12: `userHash` re-exports Prep's `lib/storage/keys.userHash` (the Prep prefix builder), so the verifier lists the prefix the audio writer used. `DeletionDeps` gained an optional `hosted` (defaults to `features().hosted`) so tests need no env. `BillingDeletionPort` is a standalone type until `BillingDriver` exists in M15, and `deletion_job.customer_id` stays null until M14 and M15 give `requestDeletion` a customer to read.
- Task 12: mutation check done: replacing the catalog query in `verifyDeletion` with a hard-coded table list made the throwaway-table tests fail (`verified` instead of `failed`); reverted. A billing failure aborts the run before any data is touched, so a customer is never orphaned. Verification rows are deleted by value (the user id, which reset tokens hold) and by identifier (the address).
- Task 13: Better Auth's `deleteUser` is not used; the confirm token lives in `lib/account/confirm.ts` on the `verification` table (identifier is a hash of the token, value is the user id). The mailed link is `APP_URL/settings?delete=<token>`, which opens the dialog at its last step and needs a click, so a link opened by a mail scanner deletes nothing. Change password passes `revokeOtherSessions: true` (the installed `changePassword` takes it). `paid` in the dialog is false until the billing milestones wire the plan.
- Task 13: with an email driver the typed phrase is refused, so it cannot be used to skip the mail; the phrase works only on a copy with no driver. The dialog's `start` and `confirm` actions are props, so component tests need no module mocks of the server actions.
- Task 14: the tick route answers GET as well as POST, because Vercel's scheduler calls a cron path with GET and the bearer header; both run the same handler. `scripts/tick.ts` (`pnpm jobs:tick`) only posts to `APP_URL/api/jobs/tick` and is not added to the image's bundled commands (a Widen test says the image `tick` command belongs to the scheduler). Unverified accounts are deleted after 7 days with no farewell mail, because the address was never proven. A job stuck in `deleting` or `verifying` is retried like a failed one.
- Task 15: the hosted suite takes its port and database from `HOSTED_E2E_PORT` (default 3100) and `HOSTED_E2E_DATABASE` (default jobsmith_hosted), so this tree can use 3600 and jobsmith_all_in_e2e. It has an added `first-run.spec.ts` (the plan lists only three specs) that creates the owner through /setup. The account made at /setup accepts the current terms at creation (hosted only), so the owner is not stopped by the terms dialog. The CI `build` job runs `pnpm test` with `HOSTED` set to an empty string rather than a second vitest run.

### Hosted M12 (Onboarding)
- Task 16: migration is `0010_uneven_quicksilver.sql`, with the `UPDATE "profile" SET "onboarded_at" = now()` backfill appended by hand after the ADD COLUMN. `generation` foreign keys are plain single-column references (opportunity cascade; stage, artifact and retry_of set null), because a composite key with `set null` would also null `user_id`. The scoped helpers filter by `user_id` and `startGeneration` (M13) checks the opportunity belongs to the caller.
- Task 17: `unpdf` 2.2.1 and `mammoth` 1.13.0 are installed here (needed by the PDF fixture check), pinned without a caret. A zip with 0xffff entries in its end record (zip64) is refused as too large. Refusal messages are the plain defaults inside `sniff.ts`; Task 20 owns the user-facing `UPLOAD_MESSAGES`.
- Task 18: real unpdf calls are `getDocumentProxy(bytes, { isEvalSupported: false })` then `extractText(doc, { mergePages: true })`; page count is `doc.numPages`; DOCX is `mammoth.convertToMarkdown({ buffer })`. `extractResumeText` takes an optional `parsers` seam (default is the lazy unpdf and mammoth import) so tests stub the parser without module mocks. Mammoth's markdown escapes (`\.`, `\-`) are stripped, since the text goes into an editor. A docx or text upload with only whitespace answers `upload_no_text`. The installed unpdf (pdf.js build without an eval path) and mammoth typings lack `isEvalSupported` and `convertToMarkdown`; both are passed through casts. `serverExternalPackages` is decided in Task 20 after the build.
- Task 19: `ResumeDraft.reason` is `ai_off`, `ai_failed` or `coverage` (null when the cleaned text is shown), and `plainDraft(text, reason)` builds the draft Task 20 stores when no model ran. A cleaned resume that is empty after trimming counts as `ai_bad_output`. The fake driver gives a default headline (first plain line of the resume) and titles `["Product Designer"]` when no `Headline:` or `Titles:` line is present, so the end to end flow always has a headline and a chip.
- Task 20: the handler lives in `lib/onboarding/upload.ts` (`handleResumeUpload`, with the session, scope, AI driver, trusted origins and clock passed in) and the route only wires it, so tests need no framework. The route calls `getUser()` and answers 401 itself; a request with no session cookie at all is still redirected to `/login` by `proxy.ts` first, which the welcome page never produces. `pnpm build` compiled the route with `unpdf` and `mammoth` as they are, so `serverExternalPackages` is unchanged.
- Task 20: a multipart body may be 16 KB over 5 MB (boundary and headers) before the stream cap trips; `sniffResume` then enforces 5 MB on the file itself. Over-cap streams answer 413 and are cancelled; pasted text over 60,000 characters answers 422, both `upload_too_large`, as the plan lists them.
- Task 20: `generation.output` holds the draft for a day. `getDraft` refuses an older one, `createDraft` clears this account's expired drafts on the way in, and a new tick step `clearExpiredResumeDrafts` (in `lib/jobs/steps.ts`) clears every account's, so resume text does not sit in the table for people who never return. `Scoped.generation` gained `clearOutputsBefore(task, before)` for it.
- Task 21: `saveOnboarding` writes the whole parsed preferences document back (stored form with defaults), changing only the empty lists. A blank headline is stored as null. `skipOnboarding` works on an account with no profile row yet (an upsert).
- Task 22: the forced redirect is a client component (`WelcomeRedirect`, in the app layout beside the terms gate) that reads `usePathname`, not a server redirect, because a layout does not re-run on client navigation and has no pathname. It calls `needsWelcome` (hosted, `onboarded_at` null, path not `/welcome` or under `/settings`). The layout now reads the profile whenever hosted is on (it already did for the terms gate), so no second query runs.
- Task 22: `/board?add=1` opens Add job through `useOpenAddFromLink` (`components/board/use-open-add.ts`). The desktop and phone boards are both mounted, so only the one whose Add job button has a layout box opens, and the query is replaced by `/board` after. The browser time zone goes to `saveOnboardingAction` at submit and is applied only while the account still has the default `UTC`. `/welcome` is in `tests/e2e/routes.ts` with no flag, since a self-hosted copy reaches it from Settings. "Skip for now" is a button styled as a link, because it runs an action and then navigates.
- Task 23: the owner made at `/setup` has `onboarded_at` null like any new hosted account, so after signing in it is also sent to `/welcome`; the existing hosted specs that expected `/board` after sign-in or verification now accept `/board` or `/welcome`. `signUpAndVerify` lands on `/welcome`; `completeOnboarding` skips it for specs that are not about onboarding. The phone project runs only `onboarding-phone.spec.ts` (paste path), as the plan says.

### Hosted M13 (Generation)
- Task 24: `lib/credits/costs.ts` holds the owner's proposed prices and caps unchanged from the plan table (placeholders until the owner confirms). `getMeter()` returns `freeMeter` for now; M14 switches it. `Scoped.db` is the handle the scope runs on, the transaction handle inside `transaction`.
- Task 25: real `generateText` fields used by `writeMarkdown`: `result.text`, `result.finishReason` (`"length"` is `ai_truncated`), `result.usage.inputTokens` and `outputTokens`; no `output` option is passed. With no `model` in the request the driver uses `writeModelId` (the configured `AI_MODEL_WRITE`) through `modelFor`; `generate` with no `model` keeps the configured small model. The Anthropic-direct driver has no zero-data-retention option, as before; only the gateway sends it. `FAKE_DEFAULTS` entries for the four write tasks return `ai_error` (a write task sent through `generate` is a mistake); `createFakeDriver` takes an optional second argument of per-task write handlers and records `writeCalls`. The fake CV echoes the first `### Title, Company` heading of the resume in the prompt, so a normal fake CV never trips the company check.
- Task 25: the fake bank writes `Say`, `Spine`, a follow-up and `Last line` for every question and never the unfilled marker, so it parses as `hasAnswer` in Prep's parser (checked in `ai-fake.test.ts`).
- Task 26: `GENERATION_POLL_MS` is written as 3000 in `lib/generate/values.ts` and a unit test pins it to `FIT_POLL_MS`, instead of importing it: `lib/fit/card.ts` pulls the fit chain and the schema file now imports `values.ts` for its enums. `stageLabelSlug` falls back to `stage` for a label with no letters or digits. `normalizeGenerated` ends every document with one newline. The schema's task and status enums now come from `lib/generate/values.ts`.
- Task 27: migration `0011_chubby_hemingway.sql` only rebuilds `event_kind_check`. The schema now builds the check text from `EVENT_KINDS` (`sql.raw`), so the list and the constraint cannot drift; `prep_drilled` is kept. The changed condition in `applyUpserts` is `options.origin === "pushed" && changed.length > 0` (it was `pushed` or `generated`). `versionNotice` says "Generated after you edited version N." for a generated version and keeps the pushed wording otherwise; the existing test that expected "Pushed" for a generated origin was updated. Mutation check done: restoring the old condition made the new "writes no artifact_pushed event" test fail; reverted.
- Task 28: the cover letter task is built by `createCoverLetterTask(bannedList)`; the shipped `coverLetterTask` uses `BANNED_PHRASES`, which is an empty array because the owner's prototype file was not read. The greeting and the signing name travel in the prompt (`Greeting:` and `Signed:` lines) rather than in the fixed instructions. Fit brief headings are matched case-insensitively as `## ` lines, in any order. Prompts are file-snapshot tested (`tests/unit/__snapshots__`).
- Task 29: Prep's real export is `parseQuestionBank(bodyMd)` in `lib/prep/parse.ts` (returns `{ questions, warnings }`); `countParsedQuestions` is its only user under `lib/generate`. The full variant is built, so the registry lists all four write tasks. The question bank key comes from `questionBankKey(stageLabel)`. The company check compares letters and digits only, lower-cased, against the whole resume text, and gives one warning per distinct missing company. The registry is typed `TaskSpec<never>` per task; `loadGenerationInputs` (Task 30) returns the matching input shape.
- Task 30: the run reads the person's note again after the response, so the note (at most 500 characters) is stored in `generation.inputs.note` next to the references; the posting and resume text are never stored (a test pins that). The profile has no name column, so the letter is signed with the resume's top `# ` heading (`profileNameFromResume`), or "not stated". Reuse is checked inside the transaction after locking the job row (`lockById`), so two simultaneous clicks on one job cannot both insert; the cap of two running runs counts the user's runs across jobs. The hosted gate answers `terms_required` for both an unverified address and out-of-date terms (`suspended` is the meter's to answer from M14). A retry's `retryOf` is kept only when the row is the caller's. Research input is the newest version of every `research` and `people_notes` document of the job and its company, in that order, clipped to 12,000 characters together. Mutation check of the in-transaction row (moving the insert outside the transaction) was not run; the rollback test asserts zero rows after a meter refusal.
- Task 31: a run whose inputs cannot be loaded at run time (the posting, resume or stage went away after the start) fails with `ai_error` and is refunded, since `RunErrorCode` has no code for it. An unchanged result keeps the existing version (`getVersion` of the version `applyUpserts` reports) as `artifact_id`, writes no event, and logs `outcome: "unchanged"`. `applyUpserts` does not check the 1 MB body limit (only `upsertArtifacts` does); the output token caps keep generated documents far below it, so the run does not add its own check. Mutation check done: removing the `settleIfRunning` guard made the "late finishing run writes nothing" test fail; reverted.

## Postponed

### Hosted M11 (Accounts)
- Task 1: none.
- Task 4: live email check (`tests/integration/email-live.test.ts`, runs with JOBSMITH_LIVE_EMAIL=1 and EMAIL_LIVE_TO) needs a Resend account with a verified domain, or an SMTP server. The launch checklist (M15 Task 58) must say: turn off open and click tracking for the sending domain in Resend.
- Task 5: the real CC0 `disposable-email-domains` list needs fetching with network access: run `pnpm refresh:disposable` once and commit the result. Until then only the 7 placeholder domains are blocked.
- Task 7: swap the hand-written `auth-shell` for the registry item when the Super AI registry can be fetched.
- Task 9: privacy and terms text needs the owner's or a lawyer's review before launch; `TERMS_VERSION` ("2026-11-21") is a placeholder effective date; plan names and prices in the terms are placeholders.
- Task 15: the hosted Playwright suite (`pnpm test:e2e:hosted`) is written but was not run (the dispatch says no Playwright); it is unverified in Chromium, WebKit and the phone project. The preview check (a real mailbox on a Vercel preview, Chrome and Safari, the deletion job read as verified) needs a Resend account, a verified sending domain and a preview environment with the hosted variables.
- Task 15: axe on the terms dialog and the new signed-out routes is written into the hosted specs and not run. The three new routes are in `tests/e2e/routes.ts` with `requiresFlag: "HOSTED"`, so the unhosted sweep skips them.

### Hosted M12 (Onboarding)
- Task 16: none.
- Task 17: none.
- Task 18: none.
- Task 19: the opt-in live check (one real run on the fictional resume with an AI key) is not run: it needs a gateway or provider key.
- Task 20: none. The signed-out 401 JSON path of the route is covered by the handler test; with no cookie at all the proxy redirects first.
- Task 21: none.
- Task 22: the keyboard-only pass and the axe scan of `/welcome` are written into the Task 23 specs, which were not run (no Playwright); the page is checked by component tests only.
- Task 23: `pnpm test:e2e:hosted` (all onboarding specs on Chromium, WebKit and the phone project, axe in light and dark on `/welcome` steps 1 and 3, the keyboard-only pass) is written but was not run (the dispatch says no Playwright). The Core suite with `HOSTED` unset was not run either; its `/welcome` axe row is in `tests/e2e/routes.ts`.
- Task 23: the Vercel preview check (each fixture format and a scanned PDF on a preview, one real-model run, Chrome and Safari at desktop and phone width) needs a preview environment and an AI key.

### Hosted M13 (Generation)
- Task 24: none.
- Task 25: the live check (one `writeMarkdown` call on the gateway with the write model and zero data retention) needs an AI Gateway key. Whether `anthropic/claude-sonnet-5` accepts `zeroDataRetention` is unverified; if the gateway refuses, the real-model checks of M13 stop and runs fail with `ai_error`.
- Task 26: none.
- Task 27: none.
- Task 28: the cover letter banned-phrase list needs the owner's prototype `lib/ai/prompts/cover-letter.ts` (career-ops-web); `BANNED_PHRASES` stays empty until the owner supplies it, so `letter_banned_phrase` never fires on real runs yet.
- Task 29: none.
- Task 30: none.
- Task 31: none.
