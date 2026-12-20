# Infrastructure

## Link previews

The built index contains the public 1200 × 630 Tanaka card. Its absolute
image URL points to tanaka.ovi.moe. The Go shell serves shared album and
invitation routes even to crawlers requesting */*. Only the route kind
selects the copy. Never put tokens, invite status, titles, member names,
post images or a token-bearing og:url in the page metadata. The messaging
service still receives the link itself. Preview requests must never join
an album. TestAlbumPreview checks the token-independent HTML and headers.
Check both routes against the built site, since Vite serves the generic
card for all routes.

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
