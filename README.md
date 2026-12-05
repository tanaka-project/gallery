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

The first account milestone is two Tanaka users with isolated Testbooru
connections. A signed-in session and its board connection should both survive
a server restart.

## Board instances

Safebooru and Danbooru are built in; Testbooru is built in only in
development builds. Open **Preferences**, or
**Manage boards** in the gallery layout menu, to add a Danbooru2 or Moebooru
instance by base URL.
Tanaka can try to detect the family, or you can select it yourself.
Custom boards are saved to the signed-in Tanaka account. Tanaka reads them
directly when the board allows it and falls back to the Tanaka server for the
owner otherwise, so boards without CORS headers, such as Konachan, work too;
images always load directly from the board. Choose
**All boards** in Search to query every visible board at once.

A profile board retains its ID when hidden from the gallery. Saved posts
from it are available through the owner's albums and Tanaka Favorites
after signing in on another device. Testbooru favorites use the connected
Testbooru account. Shared album links expose only items from built-in boards.

## Local accounts and Testbooru

Run the Laravel Go backend alongside the Vue client. The client proxies
`/tanaka-api` to the backend on `127.0.0.1:8081`.

1. In `server/`, copy `.env.example` to `.env`. Point `DATABASE_URL` at the
   Neon `dev` branch, never at `main`, which production uses. Keep the stable
   `APP_KEY` and `APP_ENV=local`. Run `go run . migrate` followed by `go run .`
   with the Go toolchain declared in `server/go.mod`.
2. In `client`, run `npm ci` and `npm run dev -- --host 127.0.0.1`.
3. Create or sign in to a Tanaka account. Switch the gallery to **Testbooru**,
   open a Testbooru post, and select **Favorite** to connect with your Testbooru
   username and API key. Use a key that can read the profile and favorites and
   add and remove favorites.

Tanaka stores sessions in Postgres and encrypts the Testbooru API key in the
account's connection row. Keep the same `APP_KEY` across restarts. Reloading
Tanaka reads the favorite from Testbooru. Signing out ends the current session.
Disconnecting deletes the current account's board connection.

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
for the Testbooru API.

See [Functional inventory](docs/feature-inventory.md) for what is implemented,
what remains open, and the proposed sequence for board interoperability and offline browsing.

See [Technical notes](docs/technical-notes.md) for known issues, decisions, and
verification status.

See [Deployment](docs/deployment.md) for Render and VPS setup.
