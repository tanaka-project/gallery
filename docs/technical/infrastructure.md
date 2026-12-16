# Infrastructure

## Go backend consolidation

On 2026-12-05 the Laravel Go module moved to `server/` and became the only
backend in the working tree. The PHP server, legacy Vite proxies, and PHP-only
test pages were removed. The Go environment file moved with the module and
stays ignored. The same Postgres database and application key are used, so
the directory move requires no data migration or key change.

## Development database

On 2026-12-06 local development moved to a Neon `dev` branch created from
`main`, so it started with the existing accounts and data. `main` is reserved
for production; Render applies migrations there on startup. The local
`server/.env` sets `APP_ENV=local`, which lets `migrate` run without `--force`
and turns off the trusted-host check. The pending `create_profile_boards`
migration was applied to `dev`. The `neondb_owner` password was rotated after
it appeared in a session transcript. There is no separate test database yet:
the Postgres integration tests run in CI and skip locally without
`TANAKA_TEST_DATABASE_URL`.

## Docker and Render deployment

The Docker image packages the Vue build and Go binary on one HTTP origin.
GitHub Actions verifies changes to `neoslop` with an isolated Postgres instance
and a container smoke test. Render follows the branch after CI passes. The
Free service runs migrations in the runtime entrypoint before accepting traffic.
The same image can run behind an HTTPS reverse proxy on a VPS. The first
hosted deploy, public board requests, and custom domain remain deployment checks.
See [Deployment](../deployment.md).
