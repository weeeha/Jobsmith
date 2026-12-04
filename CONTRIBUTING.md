# Contributing to Jobsmith

Thank you for helping. Jobsmith is AGPL-3.0 software, and the roadmap lives in the design specs under `docs/superpowers/specs`, so the first thing to know is what you can start on without asking.

## Welcome without asking

- Bug fixes that come with a failing test.
- Accessibility fixes.
- Documentation.
- New role packs (see "A good PR").
- Drivers behind an existing interface.

Everything else starts as an issue. A maintainer labels it `accepted` before you build it, because the roadmap is set in the specs and a surprise feature is hard to merge.

## Run and check

Follow the First run section of the README, then run `pnpm seed` for fictional data. Before you open a pull request, these all pass:

- `pnpm typecheck`
- `pnpm lint`
- `pnpm check:tokens`
- `pnpm check:copy`
- `pnpm check:licenses`
- `pnpm test`
- `pnpm test:e2e`

Write the test first for everything under `lib/`. This repository uses a Next.js version with breaking changes, so read the matching guide in `node_modules/next/dist/docs/` before you use a framework API (see `AGENTS.md`).

## Code rules

- `requireUser()` runs in every page, action and handler.
- `app/` and `components/` never import the database client. ESLint enforces it.
- Expected failures return a typed `Result`.
- Logs carry ids and codes, never user text.
- The fetch guard is the only path to an address a user supplied.
- Every outside service sits behind an interface with a `fake` driver and is off when unset.
- Server actions are module-level exports that take ids and re-check the user. Inline `use server` functions are refused by ESLint.

Each concept has one write path. These are the single writers; code elsewhere calls them and never writes the same rows itself.

| Single writer | Concept |
|---|---|
| `lib/pipeline` | Stage changes |
| `lib/artifacts` | Documents and their versions |
| `lib/prep/marks.ts` | Prep marks |
| `lib/prep/asked.ts` | Questions asked in interviews |
| `lib/audio/segments.ts` | Audio segments |
| `lib/library` | Library items |
| `lib/credits/ledger.ts` | The credits ledger |
| `lib/billing/state.ts` | Billing state |
| `lib/generate/run.ts` | Generation runs |
| `lib/account/delete.ts` | Account deletion |
| `lib/feed/items.ts` | Feed items |
| `lib/feed/sources.ts` | Feed sources |
| `lib/notify/write.ts` | Notifications |
| `lib/doc-export/store.ts` | Stored exports |
| `lib/companies` | Companies |
| `lib/debrief` | Debriefs |
| `lib/requests` | Requests |
| `lib/packs/choose.ts` | The chosen role pack |

Some of these modules arrive with later milestones, so a few paths do not exist yet in every branch.

## Design system

Pick in this order: a registry item, a `base-nova` primitive, a copy from the Minimal Design System, then new code recorded in `docs/design-system.md`. Use semantic tokens only, support light and dark, and keep axe at zero violations. `components/ui` and `components/super-ai` change upstream first and are re-synced here.

## Copy and hygiene

`pnpm check:copy` applies the writing rules to copy modules, `content/` and `docs/`: no em or en dashes, no exclamation marks, the banned word list, and the contrast-pair patterns it can match. Copy fixed in a milestone plan changes only after a maintainer reviews it. Use fictional companies and people, show no pay figures, include no personal data, and take screenshots from the seed only.

## Dependencies

Say in the pull request why you need a new dependency and under which license it comes. The check is `pnpm check:licenses`, which reads `scripts/licenses-allowlist.json`.

Allowed: MIT, MIT-0, ISC, 0BSD, BSD-2-Clause, BSD-3-Clause, Apache-2.0, BlueOak-1.0.0, CC0-1.0, MPL-2.0, Python-2.0, CC-BY-4.0, Unlicense, Zlib, LGPL-2.1-or-later, LGPL-3.0, AGPL-3.0, and OFL-1.1 for fonts.

Refused: GPL-2.0-only (incompatible with AGPL-3.0), SSPL, BUSL, Commons Clause, non-commercial licenses, and code with no license.

## A good PR

- One concern.
- About 400 changed lines or fewer outside tests and snapshots.
- A linked issue.
- Tests.
- Light, dark and phone screenshots for UI changes.
- A CHANGELOG line under Unreleased.
- A Conventional Commits title, as the history uses, for example `feat(home): show the next interview`.
- The CLA signed (see `CLA.md`). A bot asks once per GitHub account.

A role pack pull request adds one file in `packs/` at version 1, with `pnpm packs:check --repo` green (which requires its fictional seed) and a reviewer who works in that role.

## Questions and reports

Bugs and ideas go in the issue templates. Security reports follow `SECURITY.md`. For anything else write to PROJECT_EMAIL_NOT_SET. Maintainers are listed in `MAINTAINERS.md`.
