# Offline

## Profile status

The desktop profile and mobile Home share a compact status row. When
healthy, it shows the sync icon and label without a fill.
Keep the signed-in storage shortcut in the first row when issues expand
below it. Its ring shows used bytes as a share of the configured budget.
Omit the ring when there is no budget. Hover or focus for exact figures.
Tapping the storage icon opens Data & storage and closes the Home sheet.

## Local writes

One IndexedDB database,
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
  offline as signed in. `ensureSession` hydrates this identity from IndexedDB
  before hitting the network so route guards never wait on a slow or offline
  round-trip, then revalidates the live session in the background. `router.beforeEach`
  no longer awaits `loadBoardProfile()`. Albums, album detail, and unfiltered
  favorites render from the local mirror immediately while refreshing in the
  background; Recents and Pools show a calm offline notice when unreachable.
  The session and CSRF token are never stored.

Not covered yet: renaming and sharing albums, search pins and activity (still
server round trips); tag searches and cursor pages (still not cached).
Favorites and album search filters the posts the device still has, so it
can miss saved posts it has not shown within the post cache's week. Signing
out with unsent writes keeps them for that account until it signs in again. An
album URL opened before its first sync holds a local id; after the sync the
album reads from its server id on the next navigation.

**Regression check.** Queue an album and favorite offline, restart, then
reconnect. Check that the local album ID is replaced only once, a locked
vault pauses board sync, and another signed-in user cannot see or replay
the first user's writes.

## Worker and media

Navigation is network-first, so the page can already run the waiting worker’s
release. Compare the bundled version with the changelog sent by that worker.
When they match, let the worker activate normally after tabs close. This also
means same-version rebuilds don't prompt. With two differently versioned builds,
keep the first tab open through the update, go offline after installation and
check that Changelog shows the waiting release and labels the running version.
A fresh online navigation to the new version should show no update prompt.
Ignore replies from superseded workers.

Use `npm run build` then `npm run preview` on localhost. The dev worker
omits the app shell. Open once online under worker control, reload offline,
then reconnect. Test a new build with an already installed app. A resumed
PWA may never navigate, so check for updates on foreground and reconnect
as well as during a long session. Apply waiting updates through the user's
reload action. Check the update prompt and account status on a real phone.

Keep the shortcut editor out of the initial shell. It is cached on demand.
`client/service-worker.js` restricts public post caching by host, credentials,
path and query. Verify a simple numbered page offline. Tagged searches,
cursor pages and signed responses must not enter that public cache.

Private session is available only when signed in. Scope it to the account
in this tab's sessionStorage. Preserve it across reloads while restoring
identity, then clear it on sign-out or an account change. Guests retain
Data saver. Pause Recents writes,
new-tab context handoffs and favorite downloads. The worker asks the initiating
client before storing images or public post results, including on cache hits
that would update LRU metadata. Missing clients and timeouts skip writes.
Check simultaneous private and ordinary tabs after reload with distinct uncached
URLs. Existing cache reads, browser history and explicit account actions remain
available. Data saver pauses favorite copies across tabs on all networks.
Both switches must be off to resume copies.

The worker caches images from its media host list. Evict unpinned
entries by least recent use. Opaque responses hide their real size, so
the budget counts each as 1 MB. Never serve a cached opaque response to
a `cors` image request (`ambientGlow` and `copyImage` load images with
`crossOrigin = 'anonymous'`); refetch with CORS and replace the opaque
entry so both `cors` and `no-cors` loads work from cache afterward.
Keep the worker's IndexedDB schema in sync with the client.

**Favorite copies need a production preview check.** `mediaCache.ts` pins
URLs and uses `fetch()` for previews, samples and optional originals.
The worker's media branch requires an image destination, which ordinary
fetches lack. A pin or progress count does not prove a cached response.
Start with an uncached favorite, inspect Cache Storage before displaying
the image, then try it offline. Check eviction, opaque byte estimates and
live CDN paths separately.

## Board request pacing

Every read from a board goes through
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

Keep ID batches below the proxy's query length limit. A 200-ID Danbooru
request worked directly but exceeded the proxy's 2 KB limit. Use 100 as
the regression case. Moebooru boards answer `id:a,b,…` too (checked live on
Konachan with 100 IDs and yande.re with 40, 2026-12-17), so they are read in
the same batches with categorized tags; a single post still uses `post()`.
Verify that background copies yield to visible pages.

## LAN testing

Use `./dev --lan` for HTTPS. On plain `http://<lan-ip>`, Mobile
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
