# Side lanes built beside Prep: decisions (branch build/compare-m21)

Milestone 21 (Compare), tasks 16 to 24, built 2026-11-21 on `build/compare-m21`, cut from `docs/plans-2026-11-21` (9fdaeee). Each choice below took the recommended option, per the owner's instruction for these runs.

## Setup

- Worktree `.claude/worktrees/compare-m21`, its own `pnpm install`, `.env` with `APP_URL=http://localhost:3521` and the e2e database `jobsmith_m21_e2e` on the shared local Postgres. Unit and integration tests use PGlite in process, so they cannot collide with other lanes.

## Decisions

- `diff` (jsdiff) pinned at exact 9.0.0; it ships its own types, so no `@types/diff`. Reason: the plan names jsdiff and the installed version needs nothing else.
- The join-property test reads `tests/fixtures/export` only when present. Reason: Milestone 20 has not merged and that folder does not exist yet.
- Code fences allow up to three leading spaces. Reason: the CommonMark rule.
- `resolvePair` returns null for the whole pair when either version is missing. Reason: one clear not-found state.
- Company compare hrefs carry the bare key; job hrefs carry the prefixed ref. Reason: matches how each route parses its document key.
- The header title is version b's title. Reason: b is the version shown on the right, the newer one by default.
- Unknown key, unknown version, a one-version document and another user's scope all give `not_found`. Reason: no information leaks across users.
- Version pickers are native `<select>` elements. Reason: testable, and native pickers work best on phones.
- One `ChangeNavigator`: a fixed bar above the shell's bottom nav on phone, static in the header on desktop. Reason: one source of keyboard and focus state.
- `ChangeNavigator` and `VersionPicker` live in `components/compare/` (the plan said `lib/compare/navigator.ts`). Reason: they are client components; the plan text was corrected.
- `CompareVersionsLink` takes a `title` prop. Reason: its aria-label is "Compare versions of <title>"; the plan text was corrected.
- "Newest job of the company" for company links uses the last of `opportunity.listAll()`, falling back to `/companies`. Reason: `listSummaries` has no created date.
- The company route accepts only a bare key and a uuid-shaped id. Reason: a non-uuid id would error on the uuid column.
- The split view's scroll box is a labelled, focusable region. Reason: axe `scrollable-region-focusable` failed at phone width with `?view=split`.
- The `apply-*` Playwright projects are created here. Reason: Milestone 20 has not merged; expect a textual conflict with its project blocks.

## Known merge points

- `components/job/tab-prep.tsx` gains one import and a `CompareVersionsLink`; the Prep branch edits the same file.
- `playwright.config.ts`, `README.md` and `docs/design-system.md` are common files every milestone edits.

## Postponed

- Task 24 Step 5: push, pull request, preview deploy, and the Chrome and Safari check at desktop and phone width on a preview. Needs pushing and hosting, which are off limits for this run.
- WebKit e2e needs `pnpm exec playwright install webkit` on this Mac (revision 2359 is not installed). The executor ran webkit and phone through a temporary config pointing at the installed revision 2388; the controller reran first-run plus `apply-chromium` only.
- A fresh e2e database needs `pnpm db:migrate` once before the first run, because the web server's readiness check runs before the global setup resets the database.
# Side lanes built beside Prep: decisions (branch build/selfhost-m35)

Milestone 35 (Self-host), tasks 27 to 40, built 2026-11-21 on `build/selfhost-m35`, cut from `docs/plans-2026-11-21` (9fdaeee). Each choice below took the recommended option, per the owner's instruction for these runs.

## Setup

- Worktree `.claude/worktrees/selfhost-m35`, its own `pnpm install`, `.env` with `APP_URL=http://localhost:3535` and the e2e database `jobsmith_m35_e2e` on the shared local Postgres. Unit and integration tests use PGlite in process.

## What was built and what was left out

Built: the environment inventory and its doc tables (27); the no-session route table (28); `GET /api/health` (29); standalone output behind `JOBSMITH_STANDALONE=1` plus tracing includes (30); `pnpm scripts:build` bundling `migrate`, `seed`, `import-applications` and `serve-check` into `commands/` (31); `docker-entrypoint.sh` and the schema-ahead check (32); the Dockerfile, `.dockerignore` and license collection (33); `deploy/compose.yaml`, `compose.ci.yaml`, `env.example`, the Caddyfile, Postgres 17 (34); `deploy/backup.sh` and `restore.sh` (35); `.github/workflows/image.yml` and the smoke script (37); `release.yml` with its tag and changelog scripts (38); `docs/self-hosting.md` (39); the health e2e spec, README section and `docs/self-hosting-install-record.md` (40).

Left out because their cycle is not built:

- Task 31: `scripts/tick.ts`, `scripts/scheduler.ts`, `lib/scheduler/loop.ts` and their tests, and the `feed-scan` bundle. Need Hosted milestone 11 (`lib/jobs/index.ts`) and Feed.
- Task 32: the pack registry load in `serve-check`. It takes an injected `loadPacks` hook for milestone 33 to pass.
- Task 34: the `scheduler` and `tts` services (a test asserts neither exists, so adding one forces a test update).
- Task 35: `scheduler` dropped from the stop and start commands.
- Task 36 whole: the systemd and launchd runner units. Need bridge-two milestone 31 (`jobsmith work`).
- Task 37: the 24 MB upload step (needs Debrief milestone 28; it fails on purpose once `app/api/debrief` exists) and the previous-release upgrade step (needs a first tag). Pack steps run only when `lib/packs` exists.
- Task 39: the guide marks the scheduler, packs, the speech container and the runner units as arriving later.

## Decisions

- `DEMO_MODE` stays in the variable inventory as its own row, marked as the demo sign-in. Reason: the code reads it; owner question 12 stays open.
- The `PACKS_DIR` row stays in the doc table with a note that it takes effect once packs ship. Reason: it shares a row with `SOURCE_URL`, `MIGRATE_ON_START` and `TICK_INTERVAL_MINUTES`.
- The health matcher exclusion is `api/health(?:/|$)`. Reason: lookalike paths such as `/api/healthcheck` still go through the proxy.
- With the database down, the health schema check reports "pending". Reason: the schema cannot be read then.
- Standalone output only when `JOBSMITH_STANDALONE` is exactly `1`. Reason: the Vercel build stays unchanged.
- Bundles get a require shim banner for CommonJS dependencies.
- `commands/` is git-ignored and eslint-ignored. Reason: it is generated, and linting it failed `pnpm lint`.
- Packages that ship no license file get their declared `package.json` license recorded (18 on today's tree). Reason: failing the build on them would block every image.
- The base image digest was read with `docker pull`; the plan's `docker buildx imagetools inspect` needs buildx, which this Mac lacks.
- `postgres:17-alpine` and `caddy:2-alpine` are digest-pinned; the app image follows `JOBSMITH_TAG`.
- Caddy runs with `cap_drop: ALL` plus `NET_BIND_SERVICE` and `no-new-privileges`; Postgres keeps its capabilities. Reason: its entrypoint needs `chown` and `gosu`.
- The dev `docker-compose.yml` moves to Postgres 17. Reason: the plan's single supported major; a developer with an old 16 volume runs `docker compose down -v` once.
- `POSTGRES_PASSWORD` is made with `openssl rand -hex 16`. Reason: base64 can add `+`, `/` and `=`, which break the database URL.
- Backups land in `deploy/backups/` (git-ignored); mode 600 by umask plus a warning `chmod`.
- Workflow actions pin by version tag, as `ci.yml` does. Reason: no invented commit SHAs.
- `playwright.config.ts` omits `webServer` when `E2E_EXTERNAL_SERVER=1`. Reason: `image.yml` runs the suite against the running container.
- `changelog-section` fails when `CHANGELOG.md` exists but lacks the version. Reason: a release must not ship empty notes.
- The guide's health check runs through `node`. Reason: the image has no `curl`.
- The install record is its own doc, `docs/self-hosting-install-record.md`. Reason: the README stays a summary and the pull request pastes the template.

## Known gaps to check on the first real run

- `backup.sh` writes the storage tarball as the container user into a host-owned `deploy/backups`; the first real round trip may hit a permission error.
- The image size against the 400 MB limit is unmeasured; the `node:24-slim` base alone is 352 MB.
- `app/icon.svg` and `app/apple-icon.png` are redirected to `/login` for signed-out requests (the proxy matcher does not exclude them). It belongs to Prep milestone 10's manifest rows, which are skipped here.

## Postponed

- Any `docker build`: this Mac has no `docker buildx`, so the legacy builder rejects `--mount`. Installing buildx is the owner's call.
- `image.yml` on a real pull request, and `release.yml`: GHCR publishing and the owner cutting `v0.9.0-rc.1` and `v0.9.0-rc.2` (README items 8 and 9).
- The live compose stack, HTTPS through Caddy, the Caddy directive confirmation and the Kokoro-FastAPI details (README items 10 to 13): need a Linux machine with a public name.
- The guide run by a person other than the owner.
- Preview deploy and the Chrome and Safari check; WebKit e2e locally (revision 2359 is not installed).
