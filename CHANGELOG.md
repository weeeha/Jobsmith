# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog 1.1](https://keepachangelog.com/en/1.1.0/), and versions follow semantic versioning over the public surface listed in the design spec.

## [Unreleased]

### Added

- A "Source code" link on the sign-in page and in Settings, with the running version beside it in Settings. It points at the release tag or commit that runs, or at `SOURCE_URL` when an operator sets one.
- Contributor guide, issue and pull request templates, a code of conduct, a security policy, a CLA and a changelog check.

### Changed

- `pnpm check:copy` and `pnpm check:licenses` run in CI, and a lint rule refuses inline `use server` functions.
