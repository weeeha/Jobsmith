# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog 1.1](https://keepachangelog.com/en/1.1.0/), and versions follow semantic versioning over the public surface listed in the design spec.

## [Unreleased]

### Added

- A "Source code" link on the sign-in page and in Settings, with the running version beside it in Settings. It points at the release tag or commit that runs, or at `SOURCE_URL` when an operator sets one.
- Contributor guide, issue and pull request templates, a code of conduct, a security policy, a CLA and a changelog check.

### Changed

- The sign-up page's not-found screen has a heading and a landmark, and every page is scanned by axe in CI. The README, an accessibility statement, performance budgets (with a `perf` CI job) and a Firefox smoke project are new.
- `pnpm check:copy` and `pnpm check:licenses` run in CI, and a lint rule refuses inline `use server` functions.

### Fixed

- On a job's Prep tab, the offline and install cards now sit at the end of the page. They appear only once the page has loaded, and above the question banks they pushed everything down by about 130 pixels, so a quick tap on Quick-fire, Prepare audio or Mark could land on the wrong spot.
- In Settings, the line above the voice fields stays once the voice list loads and says how many voices there are. It used to vanish, which pulled the fields and Delete all audio up by a line just as you might tap them.
- In Drill, a key pressed the moment a step appears (Space, the right arrow or a mark key) is no longer lost: the keyboard shortcuts are listening before the step is drawn.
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
