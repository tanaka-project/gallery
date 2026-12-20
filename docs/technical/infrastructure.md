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

## Deployment

The container serves the Vue build and Go API on one origin. CI uses
isolated Postgres and a container smoke test. A push to `neoslop` can
deploy after checks pass. The runtime entrypoint migrates before accepting
traffic. Exercise additive migrations on dev first. Follow the
[deployment guide](../deployment.md) for environment and host checks.
