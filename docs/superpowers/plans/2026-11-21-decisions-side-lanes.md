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
# Side lanes built beside Prep: decisions (branch build/mcp-m30)

Milestone 30 (MCP), tasks 1 to 14, built 2026-11-21 on `build/mcp-m30`, cut from `docs/plans-2026-11-21` (9fdaeee). Each choice below took the recommended option, per the owner's instruction for these runs.

## Setup

- Worktree `.claude/worktrees/mcp-m30`, its own `pnpm install`, `.env` with `APP_URL=http://localhost:3530` and the e2e database `jobsmith_m30_e2e` on the shared local Postgres. Unit and integration tests use PGlite in process.

## What was built and what was left out

Built: `@modelcontextprotocol/sdk` 1.32.2; `authenticate`, deps and logging moved out of the handlers; `GET /api/bridge/events`; `job/v1` and `GET /api/bridge/opportunities/:slug`; the MCP registry, error mapping, instructions and static rule; tools `list_jobs`, `get_job`, `get_job_context`, `get_profile`, `write_document` (over a shared push); resources; `POST /api/bridge/mcp`; the `jobsmith mcp` relay with its token rules; the `questions` and `research` suffixes; `tests/e2e/mcp.spec.ts`; the README MCP section.

Left out because their cycle is not built (the milestone's own "Before starting" rules):

- Task 11 whole: `list_feed_items`, `GET /api/bridge/feed`, `WireFeedItem` and the context's "Open roles" section. Needs Feed (milestones 16 to 19) and `lib/companies/open-roles.ts` (milestone 23).
- Task 13: `jobsmith feed`, `runFeed`, `formatFeed`. Needs Feed and Task 11.
- Task 7: `get_prep` (no `lib/prep`), `list_documents` and `read_document` (no document read route from Apply and Research). Task 9: the document resource template, same reason.
- Task 4: `job/v1` carries `documents: []`, prep zeros and `requests: []` until those cycles land.
- Task 14: the privacy data-map row (Hosted's privacy template does not exist).

## Decisions

- SDK path (`MCP_PATH_BRANCH = "sdk"`), no hand-written JSON-RPC layer. Reason: all four protocol probes passed on the installed SDK with no network.
- A new MCP server and transport per request. Reason: the SDK's stateless Streamable HTTP transport handles one request.
- The app enforces Origin itself: a foreign Origin gets 403 `origin_refused`, no Origin is allowed. Reason: the SDK lets a request with no Origin through, and command line clients send none.
- `createMcpServer` sets `listChanged` to false on the SDK's private `_capabilities`. Reason: the SDK always advertises true and cannot be told otherwise; revisit on SDK upgrade.
- Invalid JSON answers 400 with JSON-RPC -32700; over 4 MB answers `payload_too_large`; non-POST answers 405 `method_not_allowed`. Reason: the client speaks JSON-RPC, and the bridge table has no 405 code.
- Resource not found is JSON-RPC -32002 (thrown as `McpError(-32002)`, not in the SDK's enum); a bad URI is -32602.
- An invalid resource cursor is an invalid-params error. Reason: restarting silently at page one would hide client bugs.
- `job/v1` body is the bare versioned document; the request id travels in `x-request-id`. Reason: same shape rule as `context/v1`.
- `fit` is null only when `fit_status` is none; pending or failed gives a status with null score and summary.
- The events cursor compares `created_at` truncated to milliseconds. Reason: a JS `Date` holds milliseconds while the column holds microseconds, so an untruncated cursor returns its own row again.
- `applyPush` follows the README contract signature; no suspension or quota errors. Reason: Hosted is not built.
- The relay wraps a non-JSON-RPC 4xx reply as JSON-RPC -32603 with the server's message, fills a null reply id with the request's id when known, and refuses a saved token that does not match the token pattern.
- The relay's file-mode check runs even with `--allow-env-token` when a config file exists. Reason: the acceptance says a group or world readable config refuses start.
- The `[mcp]` log line format is `[mcp] id method tool|- code Nms`, written for every request including early refusals.

## Plan fixes made on this branch

- Task 1 acceptance: the test path is `tests/integration/cli-bundle.test.ts`.
- Task 4: the documents test line now says empty values while the cycles are absent; the body has no `requestId`.

## Postponed

- Task 14 Step 5: the done-when check in Claude Code (relay and `--transport http` with a bearer header) and Claude Desktop with a real token on the owner's Mac, the preview check, push and pull request.
- The live Inspector test (`tests/integration/mcp-inspector-live.test.ts`) is written and runs only with `JOBSMITH_LIVE_MCP=1`; its Inspector flags are unconfirmed.
- WebKit e2e: revision 2359 is not installed on this Mac, so `mcp.spec.ts` ran on Chromium only.
- Owner question 10 (review the tool descriptions before shipping) stays open.
