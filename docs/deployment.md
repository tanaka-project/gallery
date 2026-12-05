# Deploying Tanaka

## Render Free

1. Merge the deployment branch into `neoslop` and wait for CI. GitHub Actions
   checks pull requests targeting `neoslop` and pushes to `neoslop`. It builds the
   client, runs a migrated Postgres integration suite, builds the Docker image,
   and checks HTTP startup, an SPA deep link, the worker and the account API.
2. Connect the GitHub repository through a Render Blueprint and select
   `neoslop` as the Blueprint branch. The repository's `render.yaml` selects
   the Free Docker service in Frankfurt, the `/healthz` probe, and
   **After CI Checks Pass** for subsequent deploys. Keep the workspace without
   a payment method for the intended Free-tier behavior.
3. Enter the Neon `DATABASE_URL` of the `main` branch and the matching stable
   `APP_KEY` in Render. Local development uses the separate `dev` branch, so
   do not copy the local `.env`. Leave `APP_ENV` unset so the server runs as
   production. To keep existing board connections and sessions readable in the
   database, preserve its key. Existing browser sessions remain scoped to
   their original hostname. The container applies pending migrations at
   startup and serves traffic after migration succeeds.
4. Verify the generated `.onrender.com` URL before attaching a subdomain.
   Add the domain in Render, set the DNS record it supplies, and add the
   hostname to the service's `TANAKA_HOSTS` environment variable.

The image serves the SPA and `/tanaka-api` on one origin. It uses
`RENDER_EXTERNAL_HOSTNAME` for Render's initial hostname and accepts custom
hostnames explicitly through `TANAKA_HOSTS`. The built frontend needs no
deployment secrets. Hashed assets can be cached, the service worker and
HTML revalidate, and account responses carry `no-store`.

[Render Blueprint reference](https://render.com/docs/blueprint-spec) ·
[Render deployment checks](https://render.com/docs/deploys#integrating-with-ci)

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
