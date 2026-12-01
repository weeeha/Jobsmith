# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog 1.1](https://keepachangelog.com/en/1.1.0/), and versions follow semantic versioning over the public surface listed in the design spec.

## [Unreleased]

### Added

- A drawn header illustration on each job page, made from the company and posting, in five styles, with a per-job switcher and a "make default" action. "Make my character" in Settings draws you into the scenes from one photo. Off unless `ILLUSTRATE_DRIVER` is set; demo mode shows bundled images.
- A "Source code" link on the sign-in page and in Settings, with the running version beside it in Settings. It points at the release tag or commit that runs, or at `SOURCE_URL` when an operator sets one.
- Contributor guide, issue and pull request templates, a code of conduct, a security policy, a CLA and a changelog check.

### Changed

- The sign-up page's not-found screen has a heading and a landmark, and every page is scanned by axe in CI. The README, an accessibility statement, performance budgets (with a `perf` CI job) and a Firefox smoke project are new.
- `pnpm check:copy` and `pnpm check:licenses` run in CI, and a lint rule refuses inline `use server` functions.
