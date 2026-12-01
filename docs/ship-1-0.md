# Shipping 1.0

What stands between the repository and a public `v1.0.0`, in the order it happens. Everything the code can do alone is done and checked in CI. What is left needs an account, a person or a decision, so it is listed here for the owner. Nothing in this repository tags, publishes, changes visibility or changes a GitHub setting.

`node scripts/pending-markers.mjs` prints every placeholder that is still unfilled, with the files that hold it.

## 1. Whole-suite verification

Run on the branch before the release pull request is opened:

```bash
pnpm typecheck && pnpm lint && pnpm check:tokens && pnpm check:copy --require-words && pnpm check:licenses && pnpm test && pnpm test:e2e && pnpm build && pnpm perf:seed && pnpm start
# in another terminal
APP_URL=http://localhost:3000 pnpm test:perf
```

Known results before the owner decisions below:

- `pnpm check:copy --require-words` fails until the banned word list in `scripts/check-copy.words.json` is filled in.
- `pnpm check:licenses` refuses `argparse` (Python-2.0) and `caniuse-lite` (CC-BY-4.0) until the owner rules on them.
- `pnpm test:perf` passes on budgets ratcheted to the 2026-12-01 CI numbers (board JavaScript 570 KB against a 220 KB target); see `docs/performance.md`.
- `pnpm packs:check --repo` and the image checks arrive with the pack and image milestones.

## 2. Owner and GitHub settings

Record each one in the release pull request, with the date.

| Item | Placeholder or setting | Where it lives |
| --- | --- | --- |
| Project address | `PROJECT_EMAIL_NOT_SET`, filled with `node scripts/set-project-email.mjs <address>` | `CONTRIBUTING.md`, `MAINTAINERS.md`, `CODE_OF_CONDUCT.md`, `CLA.md`, `SECURITY.md`, `.github/ISSUE_TEMPLATE/config.yml` |
| Licensee legal name | `CLA_LICENSEE_NOT_SET` | `CLA.md` |
| Lawyer review of the CLA | recorded with its date and the licensee name in the file, before the first outside merge | this page |
| Signatures repository | `CLA_SIGNATURES_ORG_NOT_SET`, `CLA_SIGNATURES_REPO_NOT_SET`, and the secret `CLA_SIGNATURES_TOKEN` | `.github/workflows/cla.yml` |
| Super AI Components licence | `SUPER_AI_REPO_NOT_SET`, `LICENSE_NOT_SET`, `superAiComponentsLicensed` in `scripts/notices.config.json`, then `THIRD_PARTY_NOTICES.md` re-rendered | `scripts/render-notices.mjs` |
| Banned word list | `scripts/check-copy.words.json` | then `check:copy --require-words` goes into the release verify step |
| Licence rulings | `argparse` and `caniuse-lite`, then drop `continue-on-error` on `check:licenses` in `ci.yml` | `ci.yml` |
| GitHub settings | private vulnerability reporting on, Dependabot alerts on, branch protection on `main` requiring `build`, `e2e`, `image` and `cla` | repository settings |
| Name check | the name checked for trademark conflicts | owner |

## 3. One-time checks, recorded in the pull request

| Check | What to do | Date | Result |
| --- | --- | --- | --- |
| CLA flow from a second account | open a pull request from it; the CLA check fails with the signing link and the merge is blocked; sign by comment; the check passes; CI is green; it merges | | |
| Private security report | send one through private vulnerability reporting; the owner receives it and acknowledges it | | |
| VoiceOver | macOS Safari and iOS Safari through sign-in, a board move, a job page and Listen (see `docs/accessibility.md`) | | |
| Perf and accessibility jobs on `main` | both pass after the merge, with the numbers in the job summaries | | |
| Clean-machine install | the self-hosting guide on a machine with nothing installed | | |

## 4. The release

By the owner, as `docs/releasing.md` describes:

```bash
node scripts/bump-version.mjs 1.0.0
git add package.json cli/package.json cli/src/version.ts CHANGELOG.md docs/self-hosting.md
git commit -m "chore(release): 1.0.0"
# merge through a pull request, then on that main commit:
git tag -s v1.0.0 -m "v1.0.0" && git push origin v1.0.0
```

Then confirm that `docker buildx imagetools inspect ghcr.io/weeeha/jobsmith:1.0.0` lists amd64 and arm64, that the tags `1.0`, `1` and `latest` point at it, that the GitHub Release holds the changelog section and `jobsmith.mjs`, and that the Vercel deployment of `main` shows the source link pointing at its commit.
