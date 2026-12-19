# Contributing to Tanaka

Thanks for wanting to help! Bug reports, ideas, board support and fixes are
all welcome.

## Reporting bugs and ideas

Open an [issue](https://github.com/tanaka-project/gallery/issues). For a bug,
say which board, browser and device you used, what you did and what happened.
A post or search link is the fastest way to reproduce it.

Security problems go through [SECURITY.md](SECURITY.md), not issues.

Before you start on anything bigger than a small fix, open an issue first so
we can agree on the approach. It saves you work on something that might not
fit.

## Running Tanaka locally

You need Node.js, the Go version from [server/go.mod](server/go.mod) and a
Postgres database. A local Postgres 17 works; the README mentions a Neon `dev`
branch because that is the maintainer's setup.

1. In `server/`, copy `.env.example` to `.env`. Set `DATABASE_URL` and
   generate an `APP_KEY` as the comment shows. Mail goes to the log when
   `RESEND_API_KEY` is empty.
2. From the repository root, run `./dev`. It installs the client
   dependencies, runs migrations and starts the server on `127.0.0.1:8081`
   and the client on [127.0.0.1:5180](http://127.0.0.1:5180).

The [README](README.md#local-development) covers the rest, including
background mode and testing on a phone.

## Making a change

- Branch from `neoslop` and open the pull request against it. Merging into
  `neoslop` deploys the hosted instance, so the maintainer merges.
- Keep a pull request to one change, and explain why it's needed, not only
  what it does.
- Read the matching topic in the [technical notes](docs/technical-notes.md)
  before changing behavior, and update it in place when a decision or check
  changes.
- Changes to sign-in, sessions, the vault or board credentials follow the
  [security model](docs/security-model.md).
- Migrations must be additive and safe on existing production data, because
  they run on deploy.

### UI

- Follow the [design system](docs/design-system.md). Reuse icons and
  components from `client/src/{icons,assets,components}`. `/kitchen/controls`
  shows the controls, and `/kitchen` lists every developer page.
- Check desktop and mobile widths, and touch, keyboard and mouse where they
  apply.
- Let the UI speak for itself and keep the text short. When words help,
  write in Tanaka's voice, playful and a little anime, like the emails in
  [server/mail.go](server/mail.go). Errors and warnings say plainly what
  happened and what to do.

### Boards

- Tests never write to real boards. Use the Testbooru fixture, or
  [Testbooru](https://testbooru.donmai.us) itself for manual checks.
- Keep request volume polite. Boards rate-limit, and the hosted instance
  shares its limits with every user.

## Checks

CI runs these on every pull request. Run them before you push:

```sh
cd client && npm ci && npm run typecheck && npm run build
cd server && go test ./...
```

Set `TANAKA_TEST_DATABASE_URL` to a migrated, disposable database to include
the integration tests (two accounts, restarts, passkeys, account data).

## AI assistants

Coding agents are fine to use. [AGENTS.md](AGENTS.md) holds the instructions
they read. You are responsible for what you submit: read it, test it, and be
ready to explain it.

## License

Tanaka is licensed under the [GNU Affero General Public License v3.0](LICENSE).
By contributing, you agree that your contribution is licensed under the same
terms.
