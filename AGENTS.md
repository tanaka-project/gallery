# Tanaka project guide

## Project layout

- `client/` is the Vue and TypeScript PWA. Vite builds the client and proxies
  `/tanaka-api` to `127.0.0.1:8081` during local development.
- `server/` is the Go module. It runs Laravel Go with Postgres for Tanaka
  accounts, sessions, board connections, albums, and activity.
- [README.md](README.md) contains the project goals and local setup.
  [docs/technical-notes.md](docs/technical-notes.md) is the engineering log.

## Working in this repo

- `neoslop` is the production branch. CI (`.github/workflows/ci.yml`) runs
  on every push and pull request to it. After CI passes on a push, Render
  deploys it (`render.yaml`, `autoDeployTrigger: checksPass`), and
  `deploy/start.sh` runs `migrate --force` against the production database.
  A push to `neoslop` is therefore a release.
- Work in the main checkout. Create a local branch from `neoslop` for each
  piece of work and commit there. Before merging, run the CI checks locally:
  `npm run typecheck` and `npm run build` in `client/`, and `go test ./...` in
  `server/`. For ordinary work, merge into `neoslop` locally. Keep experiments,
  research, and prototypes on their own branches. Merge them into `neoslop`
  only when the user explicitly requests it, even after local checks pass.
  Push `neoslop` only when the user wants that release, because the push builds
  and deploys it. Open a pull request or push a work branch only when the user
  asks for one, so GitHub runs no needless builds. Use a git worktree only when
  the user asks for one.
- A migration ships with the merge. Keep it additive and safe to run on the
  production data, and run it first on the Neon `dev` branch (`./dev` does).
- Run the app with `./dev` from the repository root. It builds the server,
  runs pending migrations, and starts the Go server on `127.0.0.1:8081` and
  Vite on `127.0.0.1:5180`, which proxies `/tanaka-api`. The port is strict,
  and `DEV_CLIENT_PORT` overrides it. Ctrl+C stops both. Agents use
  `./dev start`, `./dev status`, `./dev logs` and `./dev stop`, which run both
  in the background with logs in `.dev/`. Add `--lan` to open the client to a
  phone on the same network.
- Open the technical notes before changing board networking, pagination,
  offline behavior, or mobile navigation. Update the relevant entry when work
  changes an existing decision, resolves a regression, or uncovers a new
  constraint. Record the observed behavior, implementation, verification,
  and any remaining check. Mark simulated behavior and physical-device
  observations separately.
- Follow [docs/security.md](docs/security.md) when changing sign-in, sessions,
  the board vault or how board credentials are sent. It holds the security
  decisions and the step-by-step plan for passkeys and two-factor sign-in.
- Keep guest browsing available within each board's public access. Keep Tanaka
  account features on `/tanaka-api`, and pass account writes through the existing
  session and CSRF flow. Scope private records to the signed-in user and resolve
  shared album media through public board reads.
- Keep local configuration in the ignored `server/.env`. Preserve the existing
  `APP_KEY` when moving or restarting an environment. It protects session data
  and board credentials. Use `server/.env.example` for configuration examples.
- Follow [docs/design-system.md](docs/design-system.md) for every control,
  colour, type size, spacing, radius, surface and motion in the client. Its
  rules are binding; a place that must break one becomes a named exception
  there first. `/kitchen/controls` shows each control as the system defines
  it, drawn from the real classes and components.
- Prefer self-explanatory controls. Add a heading, hint, or description only
  when it tells the user something they cannot reasonably infer from the
  labels, layout, or current state. Keep useful warnings about non-obvious
  consequences. If a note explains a workaround or an avoidable limitation,
  first look for a way to fix the underlying behavior.
- Keep nested rounded shapes concentric. An outer shape's corner radius is the
  inner shape's radius plus the gap between them (a field around a 1.85rem
  round button set 0.25rem in has a radius of 0.925rem + 0.25rem), and the gap
  is the same on every side. Derive the radius from the sizes in CSS instead of
  picking a radius token that only looks close. When a control does not fit,
  use a smaller size (`--size-s`, `.button-tiny`) rather than growing the
  container around it.
- Check mobile changes with touch, keyboard, and mouse controls where applicable.
  Verify the search and gallery return paths with the existing mobile pill and
  preserve one visible set of controls for each mode.

## Local validation

- Client, from `client/` after installing the locked dependencies with `npm ci`.
  Run `npm run typecheck` and `npm run build`.
- Server, from `server/` with the Go toolchain declared in `go.mod`.
  Run `go test ./...`. Set `TANAKA_TEST_DATABASE_URL` to a migrated test database
  for the two-account and restart checks. These tests use a Testbooru fixture.
- Use `npm run preview` to test the production service worker on localhost.
  Refer to the technical notes for the distinction between mobile browser
  emulation and a physical iPhone test.
