# Boards

## Board identity

A post ID only identifies a post within one board. Use the host and base
path as the key, replacing path separators with `~` (`example.com~booru`).
Keep that key in post URLs, activity, favorites and album items. A profile's
board list can change without invalidating links. See `modules/boards.ts`
and `router.ts` for normalization and legacy redirects. Danbooru is the
default. Testbooru is a development preset.

The Add board form defaults bare hosts to HTTPS. Before detection or saving,
it removes queries, fragments and recognized Danbooru and Moebooru page
suffixes, preserving any preceding installation path. Reject embedded
credentials. Unknown paths are treated as installation paths. Keep this
interpretation separate from stored base validation so existing board keys
stay stable. Run `node --test client/tests/boardAddress.test.mjs` with Node 24.

## Public reads and failures

The adapter family determines the API. The instance supplies the base URL.
Check the packed zen-bridge dependency in `client/package.json` when testing
adapter changes. Editing the sibling checkout alone won't update Tanaka.

Keep upstream HTTP errors distinct from transport failures. For example,
Danbooru can return a readable 422 for a tag limit, while a challenge or
missing CORS headers can look like a network outage. Preserve the board's
message on direct reads and for unsigned relay 401/403/422 JSON errors
(excluding Cloudflare challenges and authenticated server calls). A failed
transfer can fall back to the anonymous relay for five minutes, while signed
reads always try direct first and wait for the account's board list and vault
load. Aborting stale autocomplete must neither trigger fallback nor change
relay preference.

The Go proxy restricts paths, destination addresses and redirects. A public
board URL can resolve to a private address. Exercise the proxy fixtures when
adding a read path. Media still comes from the board.

The shared `boards` registry stores optional capability observations per
instance (`relay_status`, `relay_checked_at`, `cors_reads`, `cors_checked_at`),
returned from `/profile/boards` and `lookupAlbumBoards` only while fresh.
Relay status TTL depends on the outcome: `ok` and non-JSON `blocked` (403)
last 6 hours, Cloudflare `challenge` lasts 15 minutes, and `unreachable`
(transport or 5xx) lasts 5 minutes. `cors_reads` is derived from
`Access-Control-Allow-Origin` on successful non-challenge JSON responses when
an `Origin` header is present, and lasts 24 hours. An in-memory cache skips
redundant database writes while a board's state is unchanged and fresh.

**Media referrer.** Danbooru's CDN requires a Referer. yande.re's file host
redirects requests that carry a foreign one. `mediaReferrer()` sends
`strict-origin` to `donmai.us` and `no-referrer` elsewhere.

**Open.** Check public presets in a browser against Safebooru and Konachan,
including CORS and signed-in fallback. Distinguish a refusal from the
deployment host from a browser-side failure.

## Connected accounts

Follow [Security model](../security-model.md) for all credential handling and test writes.
See [account verification](accounts.md) for the vault and passkey checks.
One connection belongs to a Tanaka user and board key. A Tanaka session
alone grants no upstream privileges.

Danbooru2 account operations run in the browser because the server can hit
a Cloudflare challenge. Keep the request constraints in `boardAccounts.ts`
and the "Board credentials" decision in the security model together. Restricted keys affect signed
reads too. Preferences copies the permission groups from
[danbooruPermissions.ts](../../client/src/modules/danbooruPermissions.ts).
The list includes planned operations and does not imply they all have UI.

| Purpose | Permissions |
|---|---|
| Check the account | `users:profile` |
| Browse and search | `posts:index`, `posts:show`, `posts:random`, `counts:posts`, `autocomplete:index`, `tags:index`, `related_tags:show`, `explore/posts:popular`, `iqdb_queries:create` |
| Post details | `notes:index`, `comments:index`, `artist_commentaries:index`, `pools:index`, `pools:show`, `wiki_pages:index`, `wiki_pages:show`, `artists:index`, `artists:show` |
| Favorites | `favorites:index`, `favorites:create`, `favorites:destroy` |
| Votes | `post_votes:index`, `post_votes:create`, `post_votes:destroy` |
| Comments | `comments:create`, `comments:update`, `comments:destroy`, `comment_votes:create`, `comment_votes:destroy` |
| Pins (saved searches) | `saved_searches:index`, `saved_searches:create`, `saved_searches:update`, `saved_searches:destroy` |
| Albums (favorite groups) | `favorite_groups:index`, `favorite_groups:show`, `favorite_groups:create`, `favorite_groups:update`, `favorite_groups:destroy`, `favorite_groups:add_post`, `favorite_groups:remove_post` |

When a direct read is refused with 401, 403 or 422, the client decides what to
offer, with no limits written into the code. A guest or locked-vault read of a
board with an account asks to unlock (`requestUnlock`) and retries once as the
account. If that is declined, or the board has no account yet, the gallery
banner offers **Unlock board accounts** or **Connect an account**
(`accountHint`, `pages/index.vue`). A refused signed read shows the board's own
message, and a 401 or 403 offers to connect again. A 422 is not a CORS failure:
a live Danbooru 3-tag search returns 422 with `access-control-allow-origin: *`
and a JSON `message`, so the message is readable. A dummy key returns 401.

**Check in a browser.** Exercise anonymous reads, a locked vault on a new
device, declined unlock, one successful retry and a revoked key. Stubbed
requests alone cannot establish CORS behavior on favorite creation or
removal. Board writes require the approval described in the security plan.

**Danbooru IQDB (`iqdb_queries.json`, verified 2026-12-30).** Anonymous `GET`
and `POST` requests to `/iqdb_queries.json` on Danbooru, Safebooru and Testbooru
are refused (403 `Pundit::NotAuthorizedError` on `GET`, 403
`InvalidAuthenticityToken` on `POST`). File uploads use `POST /iqdb_queries.json`
which routes to `IqdbQueriesController#create`, so restricted API keys require
`iqdb_queries:create` (not `iqdb_queries:show`). Verified in Yab against
Testbooru with an unrestricted key: `200 OK` includes
`Access-Control-Allow-Origin: *` and works directly from the browser without a
server relay. 401/403 `POST` rejections omit CORS headers because Danbooru's
`add_headers` runs after auth/authorization, so a missing permission surfaces as
a CORS/network error in the browser.

## Moebooru API keys and boards that refuse the server

**Observed (2026-12-13).** Connecting a Konachan account always failed with
401 on Render (staging), whatever the password, and worked locally. The
connection makes one request, the public user lookup, and Konachan refuses
Render's address for it; the relay to `post.json` is refused too. The
server reported this as a rejected password. Konachan sends no CORS headers
for `.json` or `.xml`, so the browser cannot reach it with an account
either: on Render, Moebooru accounts on such a board cannot work.

A refused user lookup now says the board refuses requests
from the Tanaka server. Moebooru accounts can sign in with an API key
(`username` + `api_key`, upstream `ApplicationController#set_current_user`),
the default, or with a password where Tanaka knows the board's salt. A key
is stored sealed with the `apikey:` prefix; older secrets are password
hashes. Moebooru refuses any request with a wrong key (403), so the server
checks a key when the account is connected, while a wrong password hash
still reads as a guest and fails on the first favorite. Any Moebooru board
can now connect an account with a key.

Verified locally on Konachan (2026-12-13): connecting with an API key, a wrong
key refused at once, and a favorite added and removed.

**Open.** Moebooru accounts on boards that refuse Render's address cannot
work from the Render deployment. The [probe](#board-probe-why-a-board-refuses-the-server)
found Konachan refusing Render's address while Danbooru works, and the choice
of the production host decides whether it matters.

## Board probe: why a board refuses the server

`server/probe.go` records what each catalog board answers the server from
wherever it runs. It does nothing unless `TANAKA_PROBE=1`, sends no
credentials and takes no input. It logs one JSON line per request with the
prefix `probe`: status, `cf-mitigated`, `cf-ray`, server, size, time, the
start of a body that is not JSON and an error class (`timeout`,
`connection reset`, `no such host`, `tls:`). Each cycle also reads
Cloudflare's own trace for the egress address. Every fourth cycle compares the
contact agent, HTTP/2 and each board's `/cdn-cgi/trace`, which says what
Cloudflare saw (address, data center, country, protocols).

| Variable | Default | Meaning |
|---|---|---|
| `TANAKA_PROBE` | off | `1` turns the probe on |
| `TANAKA_PROBE_EVERY` | `15m` | Time between cycles, at least one minute |
| `TANAKA_PROBE_CYCLES` | `96` | Cycles to run, then it stops (a day at the default) |
| `TANAKA_PROBE_CONTACT` | none | `https://` URL for the contact agent `Tanaka/1.0 (+URL)`, the form Danbooru asks bots to use |

The refusals leave different marks. `cf-mitigated: challenge` with HTML is a
Cloudflare challenge, decided by the address, the agent and the connection.
A 403 without it is the board's own block. A reset or timeout is a firewall,
and a 429 is a rate limit, which a shared egress address can share with
strangers. The probe measures the relay as built, with its address guard and
agent, so a result is what the relay would get.

**Observed locally (2026-12-18, a home address in CZ, not Render).**
- The relay's client speaks HTTP/1.1 to boards: a transport with its own
  dialer drops HTTP/2 unless `ForceAttemptHTTP2` is set. The probe's `h2`
  variant tests whether that matters.
- Danbooru, Safebooru and Testbooru returned JSON for `Tanaka/1.0 (image board
  browser)`, for the contact agent and for `curl`, and a challenge for a
  browser agent sent by a client that is not a browser (Danbooru asks bots to
  send a custom agent, so a browser agent does not help). Konachan.com,
  Konachan.net and yande.re returned JSON for every agent. Konachan is behind
  Cloudflare, yande.re is not.
- The same boards answered differently earlier: on 2026-12-13 Safebooru
  challenged every agent from this address and Render's relay was refused by it
  (see [accounts](accounts.md)), and Safebooru's challenge is the reason
  Danbooru is the default board. Whatever the refusal is, it changes with time,
  so one reading proves little.

**Observed on Render staging (2026-12-18, first cycle only).** The service
left through `74.220.51.161` (Cloudflare colo FRA, country DE), an address in
Render's own `74.220.48.0/20` block. For the relay's client, for HTTP/2 and for
the contact agent alike:
- Danbooru, Safebooru, Testbooru and yande.re answered 200 with JSON. The relay
  to Danbooru works, and so does Safebooru, which the relay did not reach on
  2026-12-13. The Danbooru failure seen at first is unexplained; a missing
  User-Agent in an early version is the likely cause and was not confirmed.
- Konachan.com and Konachan.net answered 403 within about 50 ms with
  Cloudflare's "Attention Required! | Cloudflare" block page. There is no
  `cf-mitigated`, so it is a block by a firewall rule or an address rule of the
  zone, not a challenge or a rate limit, and the page carries no error code.
  The agent and the HTTP version made no difference. The rule that matched is
  visible only to the zone's owner (Security events, by Ray ID), so the cause
  cannot be narrowed from outside. The same request from a home address
  answers 200, and `/cdn-cgi/trace` from Render answers 200 (it is served
  before the zone's rules and proves nothing).
- A throwaway Cloudflare Worker made the same three requests (Konachan.com,
  Konachan.net, yande.re) and all returned 200 with JSON, once, by hand. A
  Worker sends from Cloudflare's addresses, outside the blocked range, so it is
  a candidate fetch point for anonymous reads. One reading does not show it
  holds, and a zone can block Workers as well.

**Not measured.** The probe runs on the server, so it says nothing about
browser reads. Safebooru's challenge for browser reads (the reason for
`defaultKeys` in `boards.ts`) was not tested again.

**Run on staging.** Set the variables in the Render dashboard of the staging
service and read the service log. A free Render service sleeps without
incoming requests, and the probe's own requests do not wake it: keep it awake
for the day, or accept that cycles only run while someone uses it. Each start
logs a first, wide cycle, which also samples a cold start.

**Decision (2026-12-18).** Danbooru needs no relay change. For Konachan the
block follows Render's address, so it depends on where the production server
runs. Production hosting is being reconsidered, so do not build a fallback
through a Worker yet. When a host is chosen, run the probe there first: if
Konachan answers, the problem is gone with the move.

**Open.**
- Read a full day of the probe on staging, in particular whether Konachan
  ever answers and whether the Worker route holds.
- If the new host is also refused by Konachan: a Worker as the fetch point for
  anonymous reads (allowlist of hosts and paths, a signed request, a short
  cache, no logging of URLs), or a word with the board's administrators with
  the Ray ID and address of a refused request. Accounts through a Worker need a
  decision in the [security model](../security-model.md) first, because the keys would pass
  through a Cloudflare account.

## Favorite imports

Imports add missing favorites and never infer deletions from absence.
Opening Favorites can check the newest page per synced board while unlocked,
at most every five minutes. It must not prompt for credentials. A manual
full sync reads the list newest first. The 1,000-row limit is per import
chunk, not per library. Send oldest first and carry the returned `floor`
between chunks. Mark only the last chunk `final` (`boardAccounts.ts`,
`server/favorite_import.go`). Check both ordering and duplicates across
chunk boundaries and on a second import.

Danbooru favorites lack timestamps. Match positive votes by post ID for
a time estimate and tolerate missing vote permissions. Moebooru supplies
order without vote times. Preserve a single timeline across boards.

Laravel Go counts nested fields. Keep the sync route's JSON field limit
aligned with the import chunk size. `TestFavoriteImportAcceptsFullList`
checks 1,000 items through the router and rejects 1,100.
`TestPlanFavoriteTimes` covers estimates and precision upgrades.
Full and automatic imports still need real-account verification, including
deep Moebooru pagination.

## Ratings and aggregate search

A board search whose URL names no `rating` searches the user's default
ratings (`defaultRatings` in `client/src/modules/searchQuery.ts`). Content &
filters sets them on this device: General alone on a fresh device, any saved
choice, or with Remember on the ratings of the last board
search. The default is left out of the URL, so the gallery link, a tag's link
and Home keep the user's ratings, and a shared link shows its reader theirs.
Every other choice is written out, all four included. Pins and recent searches
name every rating they allow; the server kept all four as an empty field
before, and such records, like ones from before ratings existed, read as the
default. Favorites and albums start with every rating.
**Open.** Check on a phone: with Remember on, a rating changed in the panel
survives the gallery link and a tag link from a post.

Sort, width, height and the panel's other criteria are board metatags kept
in `tags` (`order:score`, `width:>=1920`, `ratio:>1`, `age:<1w`), so links,
saved positions, recent searches and pins carry them like tags
(`modules/searchCriteria.ts`). Links that still name `sort`, `width` or
`height` redirect in place, and older records fold them in for their link and
key (`boardSearch`). The server unpins only the record it was sent, so an
older pin is unpinned with its stored record. Checked live (2026-12-17):
Danbooru software (Testbooru) takes every criterion and `order:random`;
Moebooru (Konachan) takes `order:score`, `order:id`, `order:random`,
`width:>=`, `score:>=` and `ratio:`, ignores `order:favcount` and returns
nothing for `filetype:` and `age:`, so the panel offers it less. On a single
Danbooru board the panel shows each listed tag's board-wide count, read in
batches from `tags.json`; Moebooru and All boards show none.

For `?board=all`, query boards by page. Merge duplicates by MD5 when
available and fall back to board key plus post ID. Keep the source board
for links. Show partial failures alongside successful results. Check that
two posts sharing a numeric ID but lacking hashes both survive. Aggregate
search disables cursor pagination and position restoration. See
[Gallery](gallery.md) for the single-board rules.

## Pin Feed

`/feed` (opened from the **Feed** link in the Pins header or `g 0`) merges the
signed-in user's chronological pinned searches into one newest-first gallery
(`modules/feed.ts`). Non-chronological pins (`order:score`, `order:favcount`,
`order:random`, `order:id`, `ordfav:`, etc.) are excluded automatically
(`isFeedEligible`). `pinned_searches` stores `in_feed` (default true for
chronological pins) and `position` (migration 33) via
`PUT /tanaka-api/activity/pins/feed` and `PUT /tanaka-api/activity/pins/order`,
and both fields are included in account exports.

Each active pin keeps its own buffer and pagination state (Danbooru2 cursors or
numbered pages) through the per-board gate. `createFeedSession` performs a
chronological k-way merge using a watermark across non-exhausted buffers so a
low-volume query never surfaces old posts ahead of a high-volume one,
deduplicates by MD5 (falling back to `board:id`), intersects each pin's ratings
with the rating strip (docked at the foot of the Pins column on desktop, in the
page header on mobile), and surfaces partial failures without dropping working
queries.

In `pins.vue`, only the top four pins fetch and render preview strips; overflow
pins sit in a collapsible *More pins* section so mobile Home keeps About and
Help reachable. On desktop, `GalleryColumn` docks Pins on `/feed` and Search on
`/`, `/favorites`, `/albums/:id` and `/pools`, sliding between the two panes in
place when toggled from the header pill; non-sidebar pages float the same
two-pane panel at the same width and offset. **Gallery** in navigation covers
both `/` and `/feed` and remembers the last visited mode in
`tanaka-gallery-mode` (also used on a fresh visit to bare `/` while signed in).

## Favorites and album search

Favorites and albums store a board and a post ID only. To search them by
tag, each user has their own copy of the tags of the posts they saved
(`profile_post_tags`, `server/favorite_search.go`). One account's copy never
reaches another account's results. The browser sends tags in batches
(`client/src/modules/favoriteSearch.ts`). A favorite or an album item
made on a post page or a grid carries the post's tags in the same request
(`tags` on `PUT /profile/favorites/{board}/{post}` and
`POST /albums/{id}/items`), so a new favorite is searchable at once. The
outbox keeps those tags with the queued write, so one made offline still
sends them. The browser also sends tags from posts that
`fetchPosts` reads fresh from a board and from the pages a favorite sync
reads anyway (Danbooru `favorites.json` with `post[tag_string…]`, Moebooru
`vote:3` rows). In the background it sends them for saved posts the server
lists as unread, through the background lane, 100 posts per request on both
board families. The Favorites page shows the reading's progress whenever it
runs, filtered or not. The server stores tags only
for posts the user keeps as favorites or in an album. A post its board no
longer has is stored without tags, so it stops waiting. The copy refreshes
when the post cache's week runs out and a page reads the post again.

Tags match by exact name across boards. Mapping names between boards is out
of scope until a separate, verified alias list exists. Ratings are stored as
the board gave them: `g`, `s`, `q`, `e`, and `gs` for a Moebooru `s`, which
matches both General and Sensitive, as in board search. An absent `rating`
on Favorites allows every rating, unlike board search. Leaving a board scope
for Favorites turns the device’s board default into all, and
back. Danbooru meta tags are stored apart. They match searches but stay out
of the common tags. A post's tags count as an artist, character or copyright
when any matching post's board said so. Moebooru posts read through Tanaka
carry categories too.

The search panel offers Favorites beside the boards, with the boards as its
one criterion. That criterion lists the boards the saved posts come from,
each with its count as if no board were chosen. It suggests tags from
the favorites the current search finds, with counts. `fav:me` or
`ordfav:me` in any search opens Favorites with the other tags. A board
metatag such as `order:` is refused with a message, and `*` works only at a
tag's end. Favorites and an album show the search panel as the gallery does (a column
on the desktop, the pill's sheet on the phone). On an album page the panel
offers that album as a scope, named after it, with the boards as its one
criterion and no sort, as an album keeps its own order. The list shows the
tags most common among the saved posts found, as the server counts them
(`savedResults` in `galleryResults.ts`), and suggestions count the posts of
the scope: favorites, or the album (`/albums/{id}/items/tags`). A post seen on, or opened from, Favorites
or an album adds and excludes tags in that page's search (`tagSearchLinks.ts`).
Both pages keep their search while a post from them is open, so Back returns
to the same grid. Offline, they filter the posts this device still has
(`matchesOnDevice`) and say so.

`TestFavoriteSearch` covers matching, ratings, boards, order, common tags,
suggestions, two accounts, album search, the unread list, and tags sent
with a favorite or an album item. Verified
(2026-12-17) with an isolated server on a synthetic account with 38
favorites from Danbooru and Konachan. Checks used Yab on desktop and
Playwright Chromium emulating an iPhone 13 with touch, plus offline.
**Open.** Check on a physical iPhone. Check a library of several thousand
favorites: the time to read their tags in the background and the server's
response times for search and common tags.

## Pools

Pool IDs are board-local. Keep the board, name, category and order in
the index URL. Deduplicate IDs while appending 20-row pages. For Danbooru,
batch covers from post_ids in series order or sample a collection's
beginning, middle and end. Moebooru omits post IDs from its index. Fetch
three posts for visible cards via the background gate and cancel queued
reads when leaving.

Open /pools/:id?board=… directly. Preserve Danbooru post_ids order across
batches and use numbered pool:ID pages for Moebooru. The 500-post viewer
neighbor lookup limit is separate. Suppress only the matching pool row
in the viewer. Test stepping and return through detail to the filtered index.
Search in this pool opens the gallery with `pool:ID` in the tags, which
Danbooru and Moebooru both read; the search's sort replaces the pool's order.

PostList owns frame, radius and lift for both grids. Measure mobile
PoolSearch above the dock so the last sort choices remain reachable.
Keep the name field and Submit together in the pill. Check description
expansion, wiki handoff and artist commentary through ExpandableDText.

The Pools blur strip shares the Posts blur preference. It changes preview
visibility immediately, never search inclusion, and all four ratings can be
blurred. Post search only includes or excludes ratings and keeps its
last-rating safeguard; blur is set in the gallery appearance control. PrintStack uses local SVG jackets, protective pages and photo backs for hidden posts.
Select paper before resolving media. Do not fetch hidden cover files or
fade out previously visible layers. Check mixed ratings, including toggling
B mid-turn. This applies to pool and album covers only. The post grid uses blur.
Seed paper and poses by board and pool, or by album ID. Use small previews with fallback
for visible images. Preserve normal touch scrolling and tap.

Series open on mouse entry, then turn right to left. Invert the vertical
pointer coordinate for the fold. Seed a coordinated spine and ribbon pair
per pool. Share the spine color and jacket between DOM and canvas. Keep
one DOM ribbon anchored to the page block. Flip it above the top edge
with the opening spring and leave the inside cover unprinted except for
the dot pattern. Check reversal and canvas reuse between neighboring books.
Cross-origin images can taint the canvas. Draw from
existing images without readback or export. Reset on visibility changes.
Use static swaps for reduced motion or missing canvas support. Stop the
spring at rest. Two displays allow one book to close while another opens.

Collections and album covers use DOM cards. Project travel onto the entry direction to
avoid flipping on lateral motion. Tilt the moving card around the vertical
axis and shift the stack only as needed for clearance. Check that the card
clears the stack at both depth changes, including landscape cards, diagonal
entry and reversal with two or three images.

Pool descriptions collapse after six lines, artist commentary after three.
Route pool references and same-board detail URLs through poolLink. Other
hosts and pool subpages stay external. Check both board families.

WebKit fixtures covered the book ribbon, card tilt, mixed ratings, reveal,
reduced motion, picker and touch navigation at 320 and 390 px.
Chromium fixtures covered desktop and simulated 320 and 390 px touch,
paging, return paths, folds, blur and reduced motion. Live boards,
signed-in albums, Safari, physical touch and performance remain open.

## Post link previews

For /posts/{board}/{id}, link readers get public catalog metadata with a
two-second budget and the webhook metadata cache. Browser navigations with
Sec-Fetch-Mode navigate skip this lookup. Only General, Sensitive and
Moebooru Safe get media. Missing, removed, unknown, Q and E posts keep
the generic card. Clients fetch the HTTPS media from the board directly.
GIFs use the original file. MP4 and WebM include a still and OG video tags.
Playback, hotlink access and favicon display depend on the receiving app.
