# Tanaka Gallery

Tanaka is an installable gallery for browsing image boards on mobile and desktop.
A Tanaka account can connect several board accounts in one place. Users can
search and browse boards, manage favorites in the original board accounts, and
build Tanaka albums that mix posts from different boards and can be shared with
other people.

## Project goals

- Let guests browse and search within the anonymous access each board allows.
  Require a Tanaka account for saved history, pinned searches, board
  connections, and albums.
- Save search history and viewed posts to the Tanaka account. Let users pin
  queries for quick reuse.
- Accept multi-word tag input without making users type underscores. Provide
  controls for sorting and common search filters, and translate them into
  the syntax each board supports while keeping its capabilities visible.
- Keep browsing responsive with Vue, Vite, and client-side navigation. The PWA
  should open offline after its first successful load and show previously
  available content where possible.
- Read public board APIs through client-side zen-bridge adapters organized by
  board software. Use the Laravel Go backend for Tanaka accounts and private
  board account operations.
- Keep each board connection private to its Tanaka account. Encrypt board
  secrets on the server. An album item identifies a post by its board instance
  and external post ID. Sharing an album does not share the owner's board
  credentials or grant access to restricted upstream posts.
- Store Tanaka accounts, sessions, connections, and albums in
  Postgres. Use favorites on the board as the source of truth for board favorites.

The first account milestone is two Tanaka users with isolated board
connections. A signed-in session and its board connection should both survive
a server restart.

## Board instances

Every board is named by its key, the host such as `danbooru.donmai.us`. Posts
live at `/posts/{key}/{id}`, so a post link works for anyone. New accounts and
guests start with Danbooru. In **Preferences**, you can remove any board, add
one from the suggestions (Safebooru, Konachan, yande.re and, in
development, Testbooru), or add a Danbooru2 or Moebooru instance by base URL.
Tanaka can detect the family, or you can select it yourself. Guests keep
their boards in this browser, and signed-in users keep them in their account.

Tanaka reads a board directly when the board allows it. Otherwise it falls
back to the Tanaka server for signed-in users, so boards without CORS
headers, such as Konachan and yande.re, work too. Images always load directly
from the board. Choose **All boards** in Search to query every listed board at
once.

Signed-in users can connect a board account under **Account** in
Preferences: a Danbooru2 username and API key, or a Konachan or yande.re
username and password. The browser encrypts the key, or the board's password
hash, with a key derived from the Tanaka password before saving it. The
server cannot decrypt it. **Sync favorites** imports the board's favorites
and saves new Tanaka favorites to the board too. Danbooru2 requests go from
the browser, and Moebooru requests go through the server.

## Local development

Run the Laravel Go backend alongside the Vue client. The client proxies
`/tanaka-api` to the backend on `127.0.0.1:8081`.

1. In `server/`, copy `.env.example` to `.env`. Point `DATABASE_URL` at the
   Neon `dev` branch, never at `main`, which production uses. Keep the stable
   `APP_KEY` and `APP_ENV=local`. Use the Go toolchain declared in
   `server/go.mod`.
2. From the repository root, run `./dev`. It installs client dependencies on
   first run, builds the server, and runs pending migrations. It then starts
   the server on `127.0.0.1:8081` and Vite on
   [127.0.0.1:5180](http://127.0.0.1:5180), a port of its own so it does not
   collide with other Vite projects (`DEV_CLIENT_PORT` overrides it).
   Ctrl+C stops both.
   - `./dev start` runs both in the background and `./dev stop` ends them.
     `./dev status` and `./dev logs` show the state and follow `.dev/*.log`.
   - `./dev --lan` also opens the client to a phone on the same network and
     prints its address. It adds that address to `TANAKA_HOSTS` for the
     server.
3. Create or sign in to a Tanaka account. Board accounts are connected in
   **Preferences**.

Tanaka stores sessions in Postgres. Board secrets arrive already encrypted by
the browser. Keep the same `APP_KEY` across restarts. Signing out ends the current session. Removing a board or
disconnecting its account deletes the stored secret.

Signed-in users can add posts to an album from either board's post detail.
Albums are private until the owner creates a read-only link. Anyone with that
link can open the shared view without an account. Revoking the link stops
further access. Previews use public board requests in both views.

**Recents** shows the last 50 distinct searches and viewed posts for the current
account. Use **Pin search** on the results page to keep a query with its board,
sort order, and dimensions. Opening a pinned search from Recents reruns the query.
Guest activity stays out of account history.

Offline support is available in the production build. Run `npm run build` and
`npm run preview` in `client` to try it locally. After the service worker installs,
Tanaka can reopen offline and reuse available public post metadata and unfiltered
gallery pages. Account features, tag searches, and media need a network connection
when the browser has no usable response.

Set `TANAKA_TEST_DATABASE_URL` to a migrated test database to include the
two-account and restart checks in `go test ./...`. These tests use a fixture
for a Danbooru2 board.

See [Keyboard shortcuts](docs/keyboard-shortcuts.md) for key conventions,
customization and keyboard navigation.

See [Technical notes](docs/technical-notes.md) for known issues, decisions, and
verification status.

See [Deployment](docs/deployment.md) for Coolify and VPS setup.

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) to report bugs or send changes. Report
vulnerabilities privately as described in [SECURITY.md](SECURITY.md). The
[security model](docs/security-model.md) explains how accounts and board
credentials are protected.

## License

Tanaka is licensed under the [GNU Affero General Public License v3.0](LICENSE).
If you run a modified version for other people, offer them its source.
