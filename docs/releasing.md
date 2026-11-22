# Releasing

Jobsmith uses semantic versions over its public surface: the HTTP API under `/api`, the `jobsmith` command line, the self-hosting configuration (environment variable names and the compose file), the role pack format, and the database migrations that an upgrade runs. A change that breaks any of those raises the major version once the project is at `1.0.0`. Until `v1.0.0` the tags are `0.x`, and a minor bump may break the surface.

## Supported versions

- Node.js 24 LTS for the app. The command line runs on Node 22 or newer.
- Postgres 17. Postgres 16 is untested.
- Browsers: Chrome and Edge, the current and previous major version. Safari 17 or newer on macOS and iOS. Firefox, current, through a smoke project that runs the shell and pipeline specs.
- Docker Engine 24 or newer with Compose v2.

## Steps

1. Branch from `main`. Run `node scripts/bump-version.mjs <version>`. It bumps `package.json`, `cli/package.json` and `cli/src/version.ts` together, moves the body of `## [Unreleased]` in `CHANGELOG.md` under `## [<version>] - <date>` (the date is UTC), and leaves an empty `## [Unreleased]`. `node scripts/bump-version.mjs --check <version>` names any of the three files that differs.
2. Read the new changelog section. A release that needs a step from the operator says so under Changed, for example "Back up first: this release rewrites stage labels".
3. Open a pull request. Record in it the checks done by hand for the release: VoiceOver on macOS Safari and iOS Safari (see `docs/accessibility.md`), with the date and findings. Let CI go green and merge it.
4. On that `main` commit push a signed tag: `git tag -s vX.Y.Z -m "vX.Y.Z" && git push origin vX.Y.Z`.

Nothing in this repository tags or merges for the owner.

## What the release workflow does

Pushing a `vX.Y.Z` tag starts `release.yml`. It checks that the tag, the three version files and the changelog heading agree, runs the verify steps, builds the image for amd64 and arm64, pushes it to GHCR with the tags `X.Y.Z`, `X.Y`, `X` and `latest`, and creates a GitHub Release holding the changelog section and the `jobsmith.mjs` command line file. A tag with a suffix such as `v1.0.0-rc.1` is a pre-release: it publishes the image under its own tag only, never moves `X.Y`, `X` or `latest`, and marks the GitHub Release as a pre-release.

`release.yml` arrives with the image and release milestone. Until it is in the repository the steps above end at the tag.

## The first release

`docs/ship-1-0.md` lists what the owner does before `v1.0.0`: the placeholders to fill, the GitHub settings, the one-time checks and the release itself.
