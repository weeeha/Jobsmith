# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog 1.1](https://keepachangelog.com/en/1.1.0/), and versions follow semantic versioning over the public surface listed in the design spec.

## [Unreleased]

### Added

- A "Source code" link on the sign-in page and in Settings, with the running version beside it in Settings. It points at the release tag or commit that runs, or at `SOURCE_URL` when an operator sets one.
- Contributor guide, issue and pull request templates, a code of conduct, a security policy, a CLA and a changelog check.
- A first-run tour: seven short steps in a dialog, opened after the welcome page, the demo sign-in and first-run setup, and from Settings. Its last step opens Add job.
- A "What jobs are you after?" step on the welcome page when the resume is skipped, which saves titles, seniority, locations and work modes to Preferences.

### Changed

- The sign-up page's not-found screen has a heading and a landmark, and every page is scanned by axe in CI. The README, an accessibility statement, performance budgets (with a `perf` CI job) and a Firefox smoke project are new.
- `pnpm check:copy` and `pnpm check:licenses` run in CI, and a lint rule refuses inline `use server` functions.

### Fixed

- The sign-up verification link no longer fails with "invalid token" on Node 24 (the Docker image) after a PDF resume has been read on the same server.
- `deploy/backup.sh` and `deploy/restore.sh` work on hosts where your user id is not 1000. They now stream the storage tarball through the container instead of sharing the `backups` folder with it, which failed with "Permission denied".
