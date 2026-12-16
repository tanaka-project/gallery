# Offline

## Offline and LAN previews

**Offline store (2026-12-10, branch `offline-sync`).** One IndexedDB database,
`tanaka-offline` (`client/src/modules/offlineDb.ts`; the worker opens the same
schema in `client/service-worker.js`), holds the outbox, a per-account mirror of
favorites and albums, settings, and media metadata.

- **Writes never wait for the network.** Favorite toggles, album creation and
  album item add/remove apply to the mirror at once and join the outbox
  (`outbox.ts`). The pass replays rows in order after the session is read again
  (`auth.readAccount`). A newer write to the same thing replaces the older one
  still queued. Album creation takes a negative local id; the server id is saved
  on the row before the swap, so a restart does not create the album twice.
  Network failures and 401/403 stop the pass and retry in a minute. Other
  refusals stay listed as failed until dismissed.
- **Synced board favorites** replay through `writeFavorite` and wait while the
  vault is locked; the status panel offers the unlock.
- **Identity** (id and name only) is kept in settings, so a signed-in user opens
  offline as signed in. The session and CSRF token are never stored.
- **Media.** The worker stores images from the built-in board CDN hosts
  (`cdn.donmai.us`, `safebooru`/`testbooru`/`danbooru.donmai.us`), cache-first,
  tiered by URL path (`/preview/`, `/sample/`, otherwise original). Modes: off,
  recent, or recent plus full copies of favorites. The budget is 512 MB, 2 GB,
  8 GB or no limit; unpinned images are evicted least-recently-used first, and
  favorite copies are pinned and never evicted. Opaque (no-cors) responses are
  budgeted at 1 MB because their size is unknown.
- **Favorite copies** (`mediaCache.ts`): the page reads each favorite's post
  through zen-bridge, fetches its preview, sample and full images, and the worker
  stores and pins them. It pauses offline and resumes on reconnect.
- **Public metadata** cache holds 300 responses; a write refreshes recency.
- **Fonts** from Google Fonts are cached. A cold offline start with no saved
  shell shows an inline offline page.
- **Updates.** A waiting worker is applied only when the user chooses
  "Reload to update" in the status panel. The page asks the browser to check
  for a new worker on reconnect, when the app returns to the foreground (at
  most once a minute) and hourly while visible. Without that, an installed PWA
  resumed from the background never navigates, so the browser never checks and
  no update appears (2026-12-15, reported on the production install; not yet
  confirmed on a physical iPhone).
- **Status icon** (`components/syncStatus.vue`) sits left of the account chip,
  and centred above the bottom nav pill on mobile. It is shown only
  while `syncIssues` (`modules/offlineStatus.ts`) is non-empty: offline, server
  unreachable, writes failed or pending, board favorites waiting for the vault,
  a cached session not yet confirmed, or an update ready.

**Status in the account popout (2026-12-10).** The separate status flyout is
gone. The icon is a bare glyph (`syncGlyph.vue`, no glass button) whose mark
names the first issue: a cloud with a slash, "!", "×", an up arrow (lifting
while a sync runs), a lock or dots; a circle with a down arrow for an update.
Each state has a tone (`[data-sync]` in `styles/color.css`). Offline is neutral,
since it is a normal way to use Tanaka. Opening the icon opens the account
popout on desktop and the Home sheet on mobile. Both carry `syncSummary.vue`:
one row per issue with its next step (Try again, Sync now, Unlock, Reload,
Dismiss), or one "Synced" row, then the storage meter, favorite-copy progress
and a link to the offline settings. Guests get the popout too, with
connection rows and Sign in. On mobile the summary is the last section of the Home sheet,
after the menu and pins; opening it from the icon scrolls the sheet until the
summary is in view. On mobile the icon hides while a sheet is open;
before this it sat in the `pointer-events: none` chrome and could not be
tapped. Favorites, albums and an album that is not on the device show a calm
`offlineNotice.vue` instead of a red error, and reload on reconnect (favorites,
albums list). Album sharing is disabled offline and for an album made offline.
Checked: typecheck, build, glyph geometry in a static render. Not yet checked
on a device.

**Dev worker (2026-12-10).** `./dev` registers the worker too, so DevTools
shows it and images, favorites and albums are saved. The dev worker has no
app-shell cache (`tanaka-dev-worker` in `client/vite.config.mts`), so an offline
reload of a dev page fails. Test an offline reload with `npm run build` and
`npm run preview`.

**Board request pacing (2026-12-10).** Every read from a board goes through
`client/src/modules/boardGate.ts`, keyed by board, in one of two lanes:

- *Foreground* (pages, posts, albums): up to two requests in flight per board,
  started as soon as a slot is free.
- *Background* (copying favorites): one request at a time, and at least one
  second after the previous background request. It waits while the board has
  foreground work in flight.
- *Overload:* a 429 or 5xx pauses that board for 30 s, then 1, 2, 4 and 5 min
  on repeat (capped at five minutes). Foreground reads still queued fail at once
  with "asked Tanaka to slow down"; background work waits. A success resets it.

Metadata (`postCache.ts`) is kept for seven days under the settings store and
cleared when the account changes. Returning to favorites, albums or recents
makes no board requests while the entries are fresh, and two pages asking for
the same post share one request (`albums.ts`, `fetchPosts`).

What the deluge came from, before this change: `fetchPosts` sent one request
per item for Safebooru and Moebooru, all at once, and every visit repeated them.
Danbooru id searches now carry 100 ids. Checked live: the API returns all 200
of a 200-id list, but the board proxy refuses query strings over 2 KB (about
180 ids), so 100 keeps a margin. Boards other than Danbooru still need one
request per post; they are two at a time and cached after the first visit.

Copying favorites (`mediaCache.ts`) starts 10 s after it is turned on or a
favorite is added. It runs only while the tab is visible and the device online.
Favorites are read in batches of 100 through the background lane, then each
favorite's preview and sample are stored with 250 ms between images. Full originals are copied
only when "Also keep full-size originals" is on, since they are far larger;
turning it off unpins them and keeps the previews. A favorite counts
as copied only once its images are stored; a board failure stops the run and it
retries in five minutes. At one favorite a second, a library of 5,000 takes
about 1.5 hours of open tab, spread over visits. Its metadata is about 50 board
requests; the images are CDN requests.

The server throttles the relay at 120 and the proxy at 240 requests a minute
per user (`server/boards.go`). Background copying stays under 60 a minute. A
direct read that fails at the network level is retried through the relay, so one
read can cost two requests; that is unchanged.

Not covered yet: renaming and sharing albums, search pins and activity (still
server round trips); tag searches and cursor pages (still not cached). Signing
out with unsent writes keeps them for that account until it signs in again. An
album URL opened before its first sync holds a local id; after the sync the
album reads from its server id on the next navigation.

Verified: client typecheck and production build. Not yet verified: the media
path classifier against live Safebooru and Testbooru image URLs; the opaque-size
estimate; the mobile icon position; and Safari's IndexedDB and worker behaviour
on a physical iPhone (the Chromium preview covers only the worker's shell).

For physical iPhone testing, the frontend can run a preview bound to a Wi-Fi
address and proxy `/tanaka-api` to the Go service on loopback. The preview
proxy uses the backend's loopback host for the upstream request. Use
localhost or HTTPS when verifying the service worker.

**`./dev --lan` serves HTTPS** (2026-12-06). On plain `http://<lan-ip>`, Mobile
Safari 27 failed to unlock keys with `undefined is not an object` on
`crypto.subtle.importKey`. Browsers expose WebCrypto only in a secure context
(HTTPS or localhost), so the vault (`vault.ts`) and the Moebooru password hash
(`boardAccounts.ts`) cannot run on a plain HTTP LAN address. `./dev --lan`
now makes a self-signed certificate for the LAN IP with openssl in `.dev/`,
remaking it when the IP changes or it nears expiry. It passes the certificate
to Vite through `TANAKA_DEV_CERT` and `TANAKA_DEV_KEY`
(`client/vite.config.mts`), and prints an `https://` phone URL. Accept the
certificate warning once on the phone. `vault.ts` now reports a missing
`crypto.subtle` as a readable error in the unlock dialog. Verified on the Mac:
the certificate matches the LAN IP, and the page and proxied
`/tanaka-api/account` answer 200 over `https://<lan-ip>`. Remaining check:
unlocking on the physical iPhone over the HTTPS LAN URL.
