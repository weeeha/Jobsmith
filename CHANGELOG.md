# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog 1.1](https://keepachangelog.com/en/1.1.0/), and versions follow semantic versioning over the public surface listed in the design spec.

## [Unreleased]

### Added

- Companies show a logo and a short description, both set in Edit company (PNG, JPG or WebP up to 1 MB, stored with your other files). A company's name opens its profile: overview, open roles and your jobs there, people, and research.
- A floating side panel and a person avatar with an initials fallback, the shared pieces for the Feed's job panel and the company profile.
- A "Source code" link on the sign-in page and in Settings, with the running version beside it in Settings. It points at the release tag or commit that runs, or at `SOURCE_URL` when an operator sets one.
- Contributor guide, issue and pull request templates, a code of conduct, a security policy, a CLA and a changelog check.
- A first-run tour: seven short steps in a dialog, opened after the welcome page, the demo sign-in and first-run setup, and from Settings. Its last step opens Add job.
- A "What jobs are you after?" step on the welcome page when the resume is skipped, which saves titles, seniority, locations and work modes to Preferences.

### Changed
- The demo copy and `pnpm seed` now start with 14 fictional jobs at eight companies, covering every stage, with company descriptions, people, cover letters, CVs, research, prep documents and Feed roles for two tracked companies.

- The Feed has view tabs with counts, quieter filters, one card per role with its company logo, and a job panel that opens over the list. Company names open the company profile.
- Grouped boxes such as Next action and the fit box are white with a hairline instead of a grey tint, so the app keeps three surface levels.
- The sign-up page's not-found screen has a heading and a landmark, and every page is scanned by axe in CI. The README, an accessibility statement, performance budgets (with a `perf` CI job) and a Firefox smoke project are new.
- `pnpm check:copy` and `pnpm check:licenses` run in CI, and a lint rule refuses inline `use server` functions.

### Fixed

- CONTRIBUTING.md lists the four licenses the license check now allows (Python-2.0, CC-BY-4.0, Unlicense, Zlib), so the doc and the check agree again.
- Field errors in forms show in the error colour instead of the grey used for hints, and a rejected Add job form puts focus on the first field to fix.
- The Close job dialog keeps the job's name and reasons while it fades out, and no dialog flashes back to full opacity at the end of its fade.
- Add job lists Cancel before Add job, like every other dialog.
- Feed and Companies use the same title size and page padding as the other pages, so the title no longer shifts when you switch pages.
- The daily maintenance run no longer deletes accounts on a copy that is not hosted. Such a copy never verifies an email address, so the cleanup of unverified accounts removed the owner's own account once it was 8 days old. The cleanup now runs on hosted copies only.
- A Feed job left unscored by the daily scoring limit is offered again the next day, as intended. A scan that listed the job again used to reset the marker the retry read, so the job was never scored.
- Below 768px the account menu (sign out, theme) was unreachable because it lived only in the desktop rail. It now sits in the phone top bar beside the bell.
- The sign-up verification link no longer fails with "invalid token" on Node 24 (the Docker image) after a PDF resume has been read on the same server.
- `deploy/backup.sh` and `deploy/restore.sh` work on hosts where your user id is not 1000. They now stream the storage tarball through the container instead of sharing the `backups` folder with it, which failed with "Permission denied".
- A card dropped in the middle of an empty board column that had just opened under it now lands in that column. A quick drop used to go back to the column it came from without a message.
