# Infrastructure

## Database boundaries

`server/` owns the Go backend and its ignored environment file. Keep the
existing application key. Local development uses the Neon dev branch.
It was cloned from production and is unsuitable for destructive test runs.
Use a migrated test database for `TANAKA_TEST_DATABASE_URL`. Without it,
a passing local Go suite skips database-backed integration coverage.

## Deployment

The container serves the Vue build and Go API on one origin. CI uses
isolated Postgres and a container smoke test. A push to `neoslop` can
deploy after checks pass. The runtime entrypoint migrates before accepting
traffic. Exercise additive migrations on dev first. Follow the
[deployment guide](../deployment.md) for environment and host checks.
