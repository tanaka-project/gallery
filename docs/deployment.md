# Deploying Tanaka

## Coolify

1. Merge into `neoslop` and wait for CI. GitHub Actions checks pull requests
   targeting `neoslop` and pushes to `neoslop`. It builds the client, runs a
   migrated Postgres integration suite, builds the Docker image, and checks
   HTTP startup, an SPA deep link, the worker and the account API.
2. After the checks pass on a push to `neoslop`, the `deploy` job calls the
   Coolify deploy webhook. Set the repository secrets `COOLIFY_WEBHOOK_URL`
   and `COOLIFY_API_TOKEN`; without them the job skips the trigger.
3. Coolify builds the root `Dockerfile`. Give the service the Neon
   `DATABASE_URL` of the `main` branch, the matching stable `APP_KEY`, and
   `TANAKA_HOSTS`. Local development uses the separate `dev` branch, so do not
   copy the local `.env`. Leave `APP_ENV` unset so the server runs as
   production, and preserve `APP_KEY` to keep board connections and sessions
   readable. The container applies pending migrations at startup and serves
   traffic after migration succeeds.

The image serves the SPA and `/tanaka-api` on one origin and accepts hostnames
explicitly through `TANAKA_HOSTS`. The built frontend needs no deployment
secrets. Hashed assets can be cached, the service worker and HTML revalidate,
and account responses carry `no-store`.

## Docker on a VPS

Build the same image from the repository root with `docker build -t tanaka .`.
Place the runtime environment file outside the repository and restrict access.
Set `DATABASE_URL`, `APP_KEY`, and `TANAKA_HOSTS` to the public hostname. For
more than one hostname, use a comma-separated list without schemes or ports.

```sh
docker run -d --name tanaka --restart unless-stopped \
  --env-file /etc/tanaka.env -p 127.0.0.1:8080:8080 tanaka
```

Terminate HTTPS with a reverse proxy that preserves the original Host header.
Use the same Neon connection and application key when moving an existing
environment. The container needs no persistent volume. For subsequent releases,
build and replace the container using the same environment file and verify
`/healthz` through the HTTPS proxy. Deploy one instance at a time and keep
migrations compatible with the preceding release during a rollout.
