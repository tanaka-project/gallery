# Tanaka project guide

## Project layout

- `client/` is the Vue and TypeScript PWA. Vite builds the client and proxies
  `/tanaka-api` to `127.0.0.1:8081` during local development.
- `server/` is the Go module. It runs Laravel Go with Postgres for Tanaka
  accounts, sessions, board connections, albums, and activity.
- [README.md](README.md) is the public overview: features, self-hosting and
  local setup. Keep maintainer-only setup, such as the Neon branches, out of it.
  [docs/technical-notes.md](docs/technical-notes.md) indexes engineering decisions and checks.

## Working in this repo

- `neoslop` is the production branch. CI (`.github/workflows/ci.yml`) runs
  on every push and pull request to it, including `CHANGELOG.md` validation.
  Releases and production deploys are tag-driven (`.github/workflows/release.yml`):
  pushing a SemVer tag `vX.Y.Z` pointing to `neoslop` HEAD verifies that
  `CHANGELOG.md` has a valid top entry for `X.Y.Z`, runs CI, publishes the
  GitHub Release from `CHANGELOG.md`, and triggers Coolify through a webhook,
  where `deploy/start.sh` runs `migrate --force` against the production database.
  Use the `release` skill (`.agents/skills/release/SKILL.md`) to prepare
  changelog entries and release tags; never push a release tag until the user
  explicitly asks to ship that release.
- Work in the main checkout. Create a local branch from `neoslop` for each
  piece of work and commit there. Before merging, run the CI checks locally:
  `node scripts/changelog.mjs validate`, `npm run typecheck` and `npm run build`
  in `client/`, and `go test ./...` in `server/`. Keep work on its local feature
  branch for review and tweaks. Merge into `neoslop` only when the user
  explicitly requests it, even after local checks pass.
  Open a pull request or push a work branch only when the user asks for one,
  so GitHub runs no needless builds. Use a git worktree only when the user asks
  for one.
- A migration ships with the merge. Keep it additive and safe to run on the
  production data, and run it first on the Neon `dev` branch (`./dev` does).
- Run the app with `./dev` from the repository root. It builds the server,
  runs pending migrations, and starts the Go server on `127.0.0.1:8081` and
  Vite on `127.0.0.1:5180`, which proxies `/tanaka-api`. The port is strict,
  and `DEV_CLIENT_PORT` overrides it. Ctrl+C stops both. Agents use
  `./dev start`, `./dev status`, `./dev logs` and `./dev stop`, which run both
  in the background with logs in `.dev/`. Add `--lan` to open the client to a
  phone on the same network. LAN mode serves over HTTPS (`https://…:5180`,
  required for WebCrypto/vault in Safari); check `./dev status` for the actual
  address and use `curl -k` instead of plain `http://`.
- Before changing behavior, read the relevant topic in
  [technical notes](docs/technical-notes.md). Update it in place when a
  decision, constraint, regression check or unresolved issue changes.
  Remove superseded advice and leave implementation history to Git.
  Distinguish simulated checks from physical-device observations.
- Follow [docs/security-model.md](docs/security-model.md) when changing sign-in, sessions,
  the board vault or how board credentials are sent. It holds the security
  decisions and accepted risks. Vulnerability reports follow
  [SECURITY.md](SECURITY.md).
- Keep guest browsing available within each board's public access. Keep Tanaka
  account features on `/tanaka-api`, and pass account writes through the existing
  session and CSRF flow. Scope private records to the signed-in user and resolve
  shared album media through public board reads.
- Keep local configuration in the ignored `server/.env`. Preserve the existing
  `APP_KEY` when moving or restarting an environment. It protects session data
  and board credentials. Use `server/.env.example` for configuration examples.
- Follow [docs/design-system.md](docs/design-system.md) for client UI changes.
  Look for existing icons and components in `client/src/{icons,assets,components}`
  and `/kitchen/controls` (`/kitchen` lists every developer page; the Konami
  code turns on dev mode, which links it). Reuse them before creating new ones.
  Compare the rendered UI with related controls on desktop and mobile.
  Check glyph and control sizes, tap areas, even insets and concentric
  corners (outer radius = inner radius + inset).
- Let the UI speak for itself. Skip routine subtitles, headings that repeat
  labels, and hints that narrate the obvious. Explain what users can't infer,
  especially consequences they need to know before acting. Fix avoidable
  limitations before documenting workarounds.
- When words help, keep Tanaka's voice from Fate/kaleid liner Prisma Illya
  (see the emails in [server/mail.go](server/mail.go)). Let her be playful
  and draw on anime tropes just as the visuals do. The UI should make sense
  even if the joke goes over someone's head. For important messages, dial
  back the playfulness and lead with what happened and what to do next.
- Check mobile changes with touch, keyboard, and mouse controls where applicable.
  Verify the search and gallery return paths with the existing mobile pill and
  preserve one visible set of controls for each mode.
- For UI work, hand the user a concrete "Vyzkoušej" checklist (including edge
  cases such as timings, keyboard/mouse/touch, scroll, narrow widths, toggles
  off, and reduced motion) instead of driving the browser for routine checks.
  Use the browser directly only when setup would be tedious (synthetic data,
  sign-in/out, multi-account states, or precise timing measurements).

## Local validation

- Client, from `client/` after installing the locked dependencies with `npm ci`.
  Run `npm run typecheck` and `npm run build`.
- Server, from `server/` with the Go toolchain declared in `go.mod`.
  Run `go test ./...`. Set `TANAKA_TEST_DATABASE_URL` to a migrated test database
  for the two-account and restart checks. These tests use a Testbooru fixture.
- Use `npm run preview` to test the production service worker on localhost.
  Refer to the technical notes for the distinction between mobile browser
  emulation and a physical iPhone test.
