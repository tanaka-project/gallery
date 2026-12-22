# Deploying Tanaka

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Postgres connection string. The container runs pending migrations at startup before serving traffic. |
| `APP_KEY` | Yes | Application key (`base64:...`, generate with `printf 'base64:'; openssl rand -base64 32`). Encrypts sessions and stored secrets. Keep it stable across deploys and restarts. |
| `TANAKA_HOSTS` | Yes | Comma-separated public hostnames without schemes or ports (for example `tanaka.example`). |
| `TANAKA_TRUSTED_PROXIES` | Behind a proxy | Comma-separated IP addresses or CIDR ranges of your reverse proxies. See [Reverse proxies](#reverse-proxies). |
| `APP_ENV` | No | Leave unset in production. Setting `local` enables development logging and runs migrations without `--force`. |
| `PORT` | No | Port the server listens on (default `8080` in the container). |
| `RESEND_API_KEY` | No | Enables sending email (verification, account recovery, security notices) through Resend. When unset, emails are written to the server log. |
| `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME` | No | Sender address and name for outgoing email. |
| `TANAKA_PUBLIC_URL` | No | Public origin used in outgoing webhook links (falls back to `APP_URL`). |

## Optional avatar fitting

Deploy [Nakata](https://github.com/tanaka-project/nakata/blob/master/docs/coolify.md)
on the same private network. Set `NAKATA_URL` to its internal origin (including
port 8000) and `NAKATA_TOKEN` to the shared runtime secret. Leave both unset
to run Tanaka without inference. Keep `TANAKA_NAKATA_PREVIEW` unset.

After the migration and a successful authenticated check of
`/v1/capabilities` from Tanaka, run `/app/tanaka nakata:backfill-avatars` in
its container. The command processes missing geometry from stored JPEGs.
It can be repeated after outages. See [avatar geometry](technical/viewer.md#saved-avatar-geometry).

## Reverse proxies

Behind a reverse proxy that terminates HTTPS (Coolify's Traefik/Caddy, nginx,
Cloudflare, and similar), set `TANAKA_TRUSTED_PROXIES` to the IP addresses or
CIDR ranges that connect to Tanaka.

Tanaka trusts `X-Forwarded-Proto` and `X-Forwarded-For` only from listed
proxies:

- **HTTPS detection:** tells the server the visitor arrived over HTTPS so the
  session cookie gets the `Secure` flag.
- **Per-address limits:** keeps sign-in rate limits per visitor instead of
  sharing one limit across everyone behind the proxy.
- **Signed-in devices:** records the visitor's address instead of the proxy's.

If you chain proxies (for example Cloudflare → Traefik → Tanaka), list every
hop in the chain, because the server walks `X-Forwarded-For` past trusted
addresses to find the visitor. Do not trust arbitrary public addresses: anyone
who can reach the server directly can spoof `X-Forwarded-*` headers. See the
[security model](security-model.md#proxies-and-limits) for details.

## Coolify

1. Merge into `neoslop` and wait for CI. GitHub Actions checks pull requests
   targeting `neoslop` and pushes to `neoslop`. It builds the client, runs a
   migrated Postgres integration suite, builds the Docker image, and checks
   HTTP startup, an SPA deep link, the worker and the account API.
2. After the checks pass on a push to `neoslop`, the `deploy` job calls the
   Coolify deploy webhook. Set the repository secrets `COOLIFY_WEBHOOK_URL`
   and `COOLIFY_API_TOKEN`; without them the job skips the trigger.
3. Coolify builds the root `Dockerfile`. Configure `DATABASE_URL`, a stable
   `APP_KEY`, `TANAKA_HOSTS`, and `TANAKA_TRUSTED_PROXIES` (Coolify's proxy
   network, plus Cloudflare ranges if you proxy through Cloudflare). Leave
   `APP_ENV` unset so the server runs in production mode. The container applies
   pending migrations at startup and serves traffic after migration succeeds.

The image serves the SPA and `/tanaka-api` on one origin and accepts hostnames
explicitly through `TANAKA_HOSTS`. The built frontend needs no deployment
secrets. Hashed assets can be cached, the service worker and HTML revalidate,
and account responses carry `no-store`.

## Docker on a VPS

Build the same image from the repository root with `docker build -t tanaka .`.
Place the runtime environment file outside the repository and restrict access.
Set `DATABASE_URL`, `APP_KEY`, `TANAKA_HOSTS`, and `TANAKA_TRUSTED_PROXIES`
to the address or network of your reverse proxy.

```sh
docker run -d --name tanaka --restart unless-stopped \
  --env-file /etc/tanaka.env -p 127.0.0.1:8080:8080 tanaka
```

Terminate HTTPS with a reverse proxy that preserves the original `Host` header
and sets `X-Forwarded-For` and `X-Forwarded-Proto`. Use the same Postgres
database and `APP_KEY` when moving an existing environment. The container needs
no persistent volume. For subsequent releases, build and replace the container
using the same environment file and verify `/healthz` through the HTTPS proxy.
Deploy one instance at a time and keep migrations compatible with the
preceding release during a rollout.
