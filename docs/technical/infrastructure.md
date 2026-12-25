# Infrastructure

## Link previews

The built index contains the public 1200 × 630 Tanaka card. Its absolute
image URL points to tanaka.ovi.moe. The Go shell serves shared album and
invitation routes even to crawlers requesting */*. The generic card is the
default, including on invalid links or a failed lookup. Only an explicit
[owner publication](albums.md#link-previews) replaces its escaped OG title,
image URL and alt text. Configure TANAKA_PUBLIC_URL to the site's HTTPS
origin for absolute image links (same fallback as webhook links). Never
interpolate request hosts, link tokens, invite status or member names.
The messaging service still receives the link itself. Preview requests must
never join an album. TestAlbumPreview checks the fallback and TestLinkCard
checks opt-in publication. Check against the built site since Vite serves
the generic index for all routes.

## Database boundaries

`server/` owns the Go backend and its ignored environment file. Keep the
existing application key. Point local development at a separate dev database,
never production. Use a migrated, disposable database for
`TANAKA_TEST_DATABASE_URL`. Without it, a passing local Go suite skips
database-backed integration coverage.

## Deployment and releases

The container serves the Vue build and Go API on one origin. CI uses
isolated Postgres and a container smoke test.

`CHANGELOG.md` at the repo root is the single source of truth for versions and
release notes. `scripts/changelog.mjs` validates its structure in CI and
extracts release notes for GitHub Releases; Vite parses the same file at build
time into `virtual:changelog` for `/changelog`, the About version link, and
Sentry/Bugsink release tags (`tanaka@X.Y.Z`).

Pushes to `neoslop` run CI only. Pushing a SemVer tag `vX.Y.Z` triggers
`.github/workflows/release.yml`, which requires the tag to match `origin/neoslop`
HEAD and `CHANGELOG.md`'s latest version before running CI, publishing the
GitHub Release (marked prerelease while on `0.x.y`), and triggering the Coolify
deploy webhook. The runtime entrypoint migrates before accepting traffic.
Exercise additive migrations on dev first. Follow the
[deployment guide](../deployment.md) for environment and host checks.
