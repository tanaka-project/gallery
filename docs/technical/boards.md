# Boards

## Board requests, challenges, and authentication

**Observed.** A fresh browser visiting Safebooru can get a response without
CORS headers while the upstream Cloudflare challenge is active. The browser
reports a network error, so the client cannot determine the original status
code from that request. In previous browser sessions, requests began
working after a clearance session had been established.

**Implemented.** Vue reads the public board APIs through zen-bridge.
Safebooru, Testbooru and Danbooru use the same Danbooru2 adapter configured
with different instance URLs. The adapter owns list and detail normalization,
Danbooru cursor serialization, and tag autocomplete. It forwards search
terms intact and the board enforces its own query limits. A Tanaka session
does not authenticate the browser to the upstream board. Testbooru account
connections and favorites still use the server session and CSRF flow.

Tanaka pins the ESM archive `zen-bridge-2.0.0-next.1.tgz` built with
`npm pack` in the sibling zen-bridge repository. The archive builds its
JavaScript and declarations before packing. Both repositories use native
`fetch` for board reads. zen-bridge reports HTTP status and upstream payload
on `BoardHttpError`. A failed transfer raises `BoardNetworkError`, which
selects Tanaka's signed-in relay or allows the existing gallery retry.
Autocomplete cancellation propagates its abort reason and leaves the relay
preference alone. The relay uses the same-origin Tanaka session cookie.

**Verified with fixtures.** zen-bridge tests cover both adapters, cursor
queries, autocomplete cancellation, Danbooru Basic authentication and
Moebooru password-hash authentication. With the new tarball installed,
production Chromium preview recovered a guest search after a network failure,
displayed an upstream 422 and a detail 404, and aborted a stale autocomplete
without trying the relay. The signed-in fixture verified that the relay
received the session cookie, kept upstream media URLs and remembered the
relay for the browser session. Chromium mobile emulation covered returning
from the detail to the gallery by touch. Go tests passed against an isolated
local Postgres database after migration.

**Open.** Verify Safebooru and Konachan from a real browser, including CORS,
when selecting public presets. Konachan is available as a manually configured
Moebooru instance when its API is reachable from the browser.

## User-configured board instances

**Implemented.** Profile boards store an HTTP(S) base URL, adapter family and
opaque ID under the Tanaka account. The same account resolves those IDs on
another device, including boards hidden from the gallery. An album
item or Tanaka favorite stores the ID and the external post ID. Existing
album items still resolve by built-in board URL. Testbooru favorites stay
upstream.

The Go API stores and authorizes references. Public share responses include
only built-in board references and exclude profile URLs and IDs. A direct link
for a profile board requires the owning account.

**Changed: a server relay as fallback.** The original design read custom
boards only from the browser. Konachan and yande.re (Moebooru) answer without
`Access-Control-Allow-Origin`, so the browser could neither detect nor browse
them. Since 2026-12-05 a profile board is still read directly first, which
suits a self-hosted board that sends CORS headers. When a direct read fails
with a network error (blocked CORS or mixed content), that board switches to
`GET /tanaka-api/profile/boards/{id}/api/{path}` for the rest of the browser
session (`client/src/modules/boards.ts`). Detection likewise tries the board
directly and then `POST /tanaka-api/profile/boards/detect`
(`server/board_proxy.go`). The proxy requires the owning session and forwards
only read paths (`/posts.json`, `/posts/{id}.json`, `/autocomplete.json` for
Danbooru2 and `/post.json` for Moebooru). It drops cookies, accepts JSON only,
caps responses at 4 MB and 12 s, and is throttled per user. The dialer refuses
loopback, private, link-local, shared and documentation addresses after DNS
resolution, so a board URL cannot reach the host or its network, and
redirects must stay on the same origin. Media still loads directly from the
board. Built-in boards keep reading from the browser, because Safebooru
answers server requests with a Cloudflare challenge.

**Verified.** Browser tests with simulated upstream APIs covered auto and
manual family selection, browsing with the Tanaka API blocked, and mobile
search and gallery return. Isolated PostgreSQL tests covered a fresh login
after restart, album and favorite references, board hiding, rejecting
another account's ID, and removing private references from public shares.
Chromium against the same isolated database verified the profile board,
album item and favorite from a fresh browser session, including resolution
after hiding the board. The guest shared album made no requests to the
custom board.

The proxy has unit tests for the address guard, the path allowlist and a
fixture upstream. A temporary live test fetched `/post.json` from Konachan and
yande.re through `fetchBoardJSON` and got a 404 for Konachan's `/posts.json`,
which is what detection relies on.

**Superseded** by board keys below: profile board IDs and hiding were
replaced by keys and removal.

## Board keys, removable boards, and board accounts

**Changed (2026-12-06).** Boards used to be named three ways: built-in base
URLs in albums and favorites, gallery slugs such as `safebooru` in activity,
and opaque `profile-…` IDs for custom boards. A link to a post therefore
depended on the viewer's account. Every record and URL now uses a **board
key**: the host, plus any path with `/` written as `~` (`danbooru.donmai.us`,
`example.com~booru`). Posts live at `/posts/{key}/{id}`, and galleries at
`/?board={key}`. `/posts/{id}?board=safebooru` style links redirect
(`client/src/router.ts`). Migration `2026_12_06_000007_board_keys` rewrites
album items, favorites, activity payloads and board connections. It adds
`key` and `created_at` to `profile_boards`, deletes hidden boards (their
records keep resolving) and seeds Safebooru and Danbooru for every account.

There are no built-in boards any more. New accounts get Danbooru as the only
default (since 2026-12-15). Safebooru moved to the suggestions because browser
reads from it hit CORS and connectivity problems (see Board requests above).
Guests keep their list in `localStorage` (`tanaka-boards`). Any board,
including the defaults, can be removed in Preferences. Well-known boards are
offered from a catalog for one-click adding. A key outside the user's list,
such as one from a shared link, resolves from the catalog, or by detection
with the Moebooru or Danbooru2 adapters (`ensureBoard`). Signed-in users can
read such boards through `GET /tanaka-api/profile/relay/{family}/{key}/{path}`,
which has the same guards as the profile board relay. Shared albums now
include every item, because each key is a public address.

**Board accounts (changed the same day).** `board_connections` holds one
account per Tanaka user and board key. Its secret is encrypted in the
browser (`client/src/modules/vault.ts`). The key comes from PBKDF2-SHA-256
over the Tanaka password, with 600,000 iterations and a per-account salt, and
feeds AES-GCM, with `board:{user}:{key}` as associated data. The server
stores only the salt, the iteration count, a verifier (`account_vaults`) and
the ciphertext. Neither a leaked database nor a leaked `APP_KEY` reveals a
board credential. Login and registration derive the key from the password the
server has just accepted. The key is kept non-extractable in IndexedDB for
that account and deleted on sign-out. A session restored on a device without
the key opens an unlock dialog (`vaultUnlock.vue`, a modal `<dialog>`) as
soon as anything needs a board secret (`withVault`). The dialog explains that
the Tanaka password is wanted, and calls `POST
/tanaka-api/account/confirm-password` before deriving. Migration
`2026_12_06_000008_account_vaults` drops older connections that were
encrypted with `APP_KEY`, so those accounts must be connected again.

Where each request runs depends on the board family:
- **Danbooru2** requests go from the browser, because `donmai.us` answers the
  server with a Cloudflare challenge. The username and API key travel as
  `login` and `api_key` parameters. Writes are form `POST`s, and removal uses
  `_method=delete`, so no request needs a CORS preflight. Connecting checks
  `/profile.json` in the browser. Danbooru omits CORS headers on errors, so a
  wrong key surfaces as a network failure, which Tanaka reports as a
  rejection. Users should create a key limited to profile and favorites.
- **Moebooru** boards send no CORS headers. The browser computes the salted
  SHA-1 that the board expects (salts are known for Konachan and yande.re),
  encrypts it, and later decrypts it to send with each favorite or sync
  request. The server uses it for that request and does not store it.
  Moebooru's user search is a capped substring match, so a name missing from
  it is kept as typed. A wrong name or password fails on the first vote.

**Changed (2026-12-09): signed reads.** A direct read of a board with a
connected account uses that account when the vault is unlocked, which lifts
the guest limits (more search tags, a higher rate limit). The client decrypts
the secret for each read (`signedAdapter` in `modules/boards.ts`) and the
adapter adds it to the query string: `login` and `api_key` for Danbooru,
`login` and `password_hash` for Moebooru (`signIn` in `modules/safebooru.ts`).
zen-bridge's own sign-in sends an `Authorization` header, which needs a CORS
preflight, so it is not used. The Tanaka relay still reads anonymously, because
the server never holds the key. A locked vault reads anonymously, and nothing
prompts on the read itself.

When a direct read is refused with 401, 403 or 422, the client decides what to
offer, with no limits written into the code. A guest or locked-vault read of a
board with an account asks to unlock (`requestUnlock`) and retries once as the
account. If that is declined, or the board has no account yet, the gallery
banner offers **Unlock board accounts** or **Connect an account**
(`accountHint`, `pages/index.vue`). A refused signed read shows the board's own
message, and a 401 or 403 offers to connect again. A 422 is not a CORS failure:
a live Danbooru 3-tag search returns 422 with `access-control-allow-origin: *`
and a JSON `message`, so the message is readable. A dummy key returns 401.

**Verified.** The request builders were checked with a stubbed `fetch`: an
anonymous Danbooru read is unchanged, a signed one adds `login` and `api_key`
without an Authorization header, and Moebooru adds `login` and `password_hash`.
Typecheck and build pass. **Remaining:** check the unlock prompt, the
banner actions and the retry against a real account in the browser, including a
locked vault on a new device, a declined unlock and a revoked key.

With **Sync favorites** on, enabling it or **Sync now** imports up to 1000
board favorites. Danbooru2 sends post IDs collected in the browser, and
Moebooru uses `vote:3:{user}` read by the server. A Tanaka favorite change is
written to the board first, and a rejected board write leaves both sides
unchanged.

**Import never removes.** Sync only adds board favorites to Tanaka. A board
favorite that Tanaka does not have yet is read and copied, and nothing removes
it from the board. The board is written only when the user changes a favorite
in Tanaka. Opening **Favorites** also imports the newest page (200 on
Danbooru2, 100 on Moebooru) for each board with sync on, at most every 5
minutes per board. It runs only while the vault is unlocked, never asks for
the password, and reloads the list when something was new.

**Full import and one timeline.** There is no cap on the number of favorites.
The browser reads the whole list newest first and sends it to
`POST …/account/sync` oldest first in parts of 1000, carrying `floor` (the
last assigned time) from one part to the next. `final` marks the newest part.
Favorites from all boards share one list ordered by
`profile_favorites.favorited_at` (migration `2026_12_06_000009_favorite_times`).
- Danbooru2 `favorites` rows have no time (only `id`, `user_id`, `post_id`).
  However, `Favorite#upvote_post_on_create` casts an upvote, and
  `post_votes.created_at` is the exact time. The browser reads
  `/favorites.json?only=id,post_id,post[created_at]` and
  `/post_votes.json?search[score]=1&search[is_deleted]=false&only=id,post_id,created_at`,
  1000 rows a page, following `page=b<last id>`. Vote reading stops at about
  twice as many votes as favorites. A key without `post_votes:index` still
  imports with estimates. A full import of N favorites takes about 2N/1000
  requests (before: N/200). The automatic check takes 2.
- Moebooru returns only scores with votes (`batch_api_data`) and no vote
  time. `order:vote` sorts by `post_votes.updated_at`, so the order is right.
  `POST …/account/favorites` reads 5 pages of 100 per call through the
  server, with each post's `created_at`.
- Where no exact time is known (`server/favorite_import.go`,
  `planFavoriteTimes`), walking oldest first, a favorite gets the later of
  its post's upload time and 1 ms after the previous favorite, because it is
  never older than its post and the board order holds. In the final part,
  favorites newer than the newest one Tanaka already had get at least
  `board_connections.favorites_synced_at`, because they arrived since the
  last sync. `favorited_precision` (0 = rows from before this change, 1 =
  estimated, 2 = exact) lets a later import replace a time only with a more
  precise one. A favorite made in Tanaka is exact (`now()`).

**413 on a full import (resolved).** The first Danbooru key test answered
**Sync now** with `413 The POST data is too large.` Laravel Go limits a JSON
body to 1000 fields by default and counts array elements, so 1000 post IDs
plus the `postIds` key went over it. The sync route now sets
`Limits{Fields: favoriteImportLimit + 16}`.
With items of three fields, the limit is now `4*favoriteImportChunk + 16`.
`TestFavoriteImportAcceptsFullList` posts a 1000-item part through the real
router (the earlier 1000-ID version failed with 413 before the fix) and
expects 413 for 1100. `TestPlanFavoriteTimes` covers order, exact and
estimated times, precision upgrades, the since-last-sync rule and favorites
without a time. In Yab, public Danbooru reads confirmed the nested
`only=…,post[created_at]`, the `b<id>` cursor, and that the newest favorites
and upvotes name the same posts. The Postgres integration test was updated
for the new flow, but was not run (no test database). Migration
`2026_12_06_000009_favorite_times` ran on the Neon dev branch on 2026-12-06
(batch 7). A query check found the two `profile_favorites` columns,
`board_connections.favorites_synced_at` and the `profile_favorites_user_time`
index. The one existing favorite got a time with precision 0, and the time
order matches the earlier ID order. The full import and the automatic check
have not been tried with a real account. It is also unknown whether Konachan
or yande.re limit deep `post.json` pages.

Production responses now carry a Content-Security-Policy with
`script-src 'self'`, which limits what an XSS could do with an unlocked key.

**Danbooru API key permissions.** A restricted Danbooru key applies its
permissions to every request that carries it, reads included. Tanaka will send
the key with reads too, so Member and Gold accounts keep their benefits: a
higher rate limit, 3 search tags instead of 2, posts hidden from guests, 250
saved searches and 10 favorite groups. That covers today's features and the
planned ones: votes, comments, pins as saved searches, and albums as favorite
groups. Preferences shows this list and can copy it
(`client/src/modules/danbooruPermissions.ts`). Do not restrict the key to IP
addresses, because the requests come from the user's own browsers.

| Purpose | Permissions |
|---|---|
| Check the account | `users:profile` |
| Browse and search | `posts:index`, `posts:show`, `posts:random`, `counts:posts`, `autocomplete:index`, `tags:index`, `related_tags:show`, `explore/posts:popular` |
| Post details | `notes:index`, `comments:index`, `artist_commentaries:index`, `pools:index`, `pools:show`, `wiki_pages:index`, `wiki_pages:show`, `artists:index`, `artists:show` |
| Favorites | `favorites:index`, `favorites:create`, `favorites:destroy` |
| Votes | `post_votes:index`, `post_votes:create`, `post_votes:destroy` |
| Comments | `comments:create`, `comments:update`, `comments:destroy`, `comment_votes:create`, `comment_votes:destroy` |
| Pins (saved searches) | `saved_searches:index`, `saved_searches:create`, `saved_searches:update`, `saved_searches:destroy` |
| Albums (favorite groups) | `favorite_groups:index`, `favorite_groups:show`, `favorite_groups:create`, `favorite_groups:update`, `favorite_groups:destroy`, `favorite_groups:add_post`, `favorite_groups:remove_post` |

Only the profile check and favorites use the key so far. Authenticated reads,
votes, comments, pin sync and album sync are next.

**Media referrer.** Danbooru's CDN requires a Referer. yande.re's file host
redirects requests that carry a foreign one. `mediaReferrer()` sends
`strict-origin` to `donmai.us` and `no-referrer` elsewhere.

**Verified.** Go unit tests cover key derivation, Danbooru2 and Moebooru
account calls against fixtures (verify, list favorites, idempotent add and
remove, rejected vote), and the address guard. The Postgres integration test
was rewritten for the new routes but was not run (no test database). The
migration ran on the Neon dev branch. In Yab on the developer account, these
resolved under their new keys: albums, favorites, activity, and
Konachan.net. yande.re post 1200000 opened from a link outside the list via
the relay, with the image. Adding and removing yande.re from the catalog
worked. A Danbooru account check showed the challenge message.

**Vault verification.** A Node script bundled `vault.ts` with a stubbed API
and checked the following: creating the vault once, sealing and opening a
secret, binding to the board, refusing while locked, rejecting a wrong
password, and re-deriving after a lock. Against the dev database, a throwaway
account checked these:
- `confirm-password` accepted the right password and rejected a wrong one.
- A Konachan connection was stored as an opaque blob.
- Sync could be enabled and run.
- A favorite with a wrong hash was rejected by Konachan and not stored.
- Disconnecting removed the connection.

The production build ran behind the CSP with fonts and relayed Konachan
previews. The account was then deleted. Headless Chromium on a throwaway account checked the unlock dialog: a
wrong password was refused, and the right one closed the dialog and showed
the connect form. Yab could not run this check, because a password manager's
frame keeps the agent off pages with a password field.

**Open.** Danbooru2 browser writes are unverified with a real key. It is not
yet known whether Danbooru sends CORS headers on a successful `POST
/favorites.json` and on the `_method=delete` form. Password change and reset
do not exist yet. A change must re-encrypt the secrets, and a reset loses
them. Board reordering has no UI. The default board is the first in the
list.

## Moebooru API keys and boards that refuse the server

**Observed (2026-12-13).** Connecting a Konachan account always failed with
401 on Render (staging), whatever the password, and worked locally. The
connection makes one request, the public user lookup, and Konachan refuses
Render's address for it; the relay to `post.json` is refused too. The
server reported this as a rejected password. Konachan sends no CORS headers
for `.json` or `.xml`, so the browser cannot reach it with an account
either: on Render, Moebooru accounts on such a board cannot work.

**Implemented.** A refused user lookup now says the board refuses requests
from the Tanaka server. Moebooru accounts can sign in with an API key
(`username` + `api_key`, upstream `ApplicationController#set_current_user`),
the default, or with a password where Tanaka knows the board's salt. A key
is stored sealed with the `apikey:` prefix; older secrets are password
hashes. Moebooru refuses any request with a wrong key (403), so the server
checks a key when the account is connected, while a wrong password hash
still reads as a guest and fails on the first favorite. Any Moebooru board
can now connect an account with a key.

**Verified.** `go test ./...` with fixtures for a right and a wrong key and a
vote signed by a key. `npm run typecheck` and `npm run build` pass.

Verified locally on Konachan (2026-12-13): connecting with an API key, a wrong
key refused at once, and a favorite added and removed.

**Open.** Moebooru accounts on boards that refuse Render's address cannot
work from the Render deployment.

## Rating filter and universal activity

Criteria offer a rating filter on every board, stored as
`rating=safe,sensitive` (zen-bridge rating names). Danbooru2 receives one
`rating:g,s` term. Moebooru has no comma lists and a single `s` for general
and sensitive, so it receives exclusions such as `-rating:q -rating:e`. A
rating term typed by hand takes precedence. Size and sort remain
Danbooru2-only. Verified in Yab: All boards sent `rating:g,s` to each
Danbooru2 board, and Danbooru returned only g and s posts.

**Changed (2026-12-06).** The search form sets each rating to Off, Blur or On.
Off leaves it out of the search and applies on submit, like the other
criteria; at least one rating stays in. Blur and On are a display preference
(`tanaka-blurred-ratings` in local storage) that applies at once to every
grid, pins included. It starts from the old `tanaka-blur-explicit` setting, so
Explicit stays blurred by default. The Recents blur checkbox is gone. The
switch collapses to a row of rating letters with a state icon (open eye on,
dashed eye blurred, crossed eye off), which expands to the full rows.

**Changed (2026-12-06).** A blurred preview revealed itself the instant the
pointer crossed it, so sweeping across a grid uncovered every tile on the way.
Hovering now clears the blur only after the pointer rests for 520 ms, the
same wait as the post details card, and leaving blurs it again at once. It is
a `transition-delay` on the hover state in `post.vue` and `pins.vue` (pins
also on keyboard focus); reduced motion drops the fade but keeps the wait.
`b` still shows everything at once. The blur also faded toward transparency
at the picture's edges and let the dark frame bleed in, so a blurred picture
is drawn at `scale(1.2)` inside its cropping frame and settles to its own size
as it clears. An SVG `feGaussianBlur` with `edgeMode="duplicate"` would clamp
the edges without the crop, but browser support for it is uneven and SVG
filters on HTML are slow in Safari. Not yet checked by hand: a sweep, a rest,
a scroll under a still pointer, the edges of tiny tiles, and Safari.

**Changed (2026-12-15).** A search whose URL names no `rating` now shows General
and Sensitive only (`defaultRatings` in `client/src/modules/searchQuery.ts`),
as Safebooru does. Questionable and Explicit stay off until the criteria turn
them on. The default is left out of the URL; an explicit list of all four is
written as `rating=safe,sensitive,questionable,explicit`, because an absent
parameter now means the default and not every rating. Saved pins and activity
records without a rating field are read with the new default too, so a search
saved before this change shows General and Sensitive until it is saved again.
**Open.** Check on a phone and in Yab on Danbooru: the first search after
opening Tanaka sends `rating:g,s`, and the criteria show General and Sensitive
selected.

Activity and pins store the gallery board ID (built-in slug, `all`, or a
profile board ID) and the rating. The server accepts profile IDs only for
boards the account owns. The payload is JSON text, so no migration was
needed. Recents names a board that no longer resolves "Removed board".

Testbooru is built in only in development builds; it remains the fixture for
the upstream favorite connection. The server still treats its URL as built in,
so a production account cannot add it as a profile board.

## Searching all boards

`?board=all` searches every visible board, including the owner's profile
boards, with the same page number. Results go through zen-bridge's `dedupe`
with an md5 comparer that keeps posts without an md5. "Newest" interleaves
by creation date; other orders alternate between boards. Each post remembers
its board, so gallery keys use `board:id` and a post opens on its own board.
A failing board is retried once, then listed under the results instead of
failing the search. Danbooru2 filters apply only to Danbooru2 boards.
Position restore and cursors are off in this mode. Danbooru
carries explicit posts, so this mode mixes them in with Safebooru results.
Verified in Yab on desktop against Safebooru, Testbooru and Danbooru, including
opening a post and returning.

## Pool browser (2026-12-15)

The Pools placeholder now lists one configured board at a time. Pool IDs are
board-local. Query, board and page live in the URL. Danbooru uses pools.json
with search[name_contains], Moebooru uses pool.json with query and fixed
20-row pages. The proxy permits that list read. Full pages offer Next, so an
exact multiple of 20 can lead to an empty page with Previous.
Viewer titles and /pools/:id open the existing gallery using ordpool:ID on
Danbooru (numbered pagination) and pool:ID on Moebooru. The 500-post limit
in viewer neighbour lookup stays separate from gallery pagination.
Checked adapter fixtures, typecheck, build and Go tests. Live boards, browser
navigation and physical touch remain unchecked.
