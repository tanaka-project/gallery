# Tanaka functional inventory

Snapshot of the `neoslop` working tree on 2026-12-05. Status is based on
client entry points, server routes and the local zen-bridge 1.1.2 source.
Earlier runtime observations are recorded in [Technical notes](technical-notes.md).

## Board interoperability and the zen-bridge port

| Area | Current behavior | Open work |
| --- | --- | --- |
| Public reads | The gallery, detail, tag suggestions and album previews use the instances' public APIs in the browser through zen-bridge. | Check upstream access in a production browser, including CORS and Cloudflare. |
| Normalization | zen-bridge has separate Danbooru2 and Moebooru adapters that return a shared post shape. Boards come from a per-user list (account or browser) seeded with Safebooru and Danbooru; Konachan, yande.re and Testbooru (development) are one-click suggestions. | Verify more Moebooru instances and their password salts. |
| Search and pagination | Positive and negative tags, autocomplete, sort and minimum dimensions use Danbooru syntax. zen-bridge forwards terms intact and the upstream enforces the applicable limit. The gallery uses ID cursors for eligible queries and page numbers for others. | Represent capabilities per adapter when adding a board with different search behavior. |
| Board identity | Every URL and record uses a board key (host, path joined by `~`). Posts live at `/posts/{key}/{id}`; legacy `/posts/{id}?board=` links redirect. Unknown keys resolve from the catalog or by detection. | Board reordering. |
| Connections and favorites | Each listed board can hold one account: a Danbooru2 API key, or a Moebooru password hash for Konachan and yande.re. The browser encrypts it with a key derived from the Tanaka password. Danbooru2 requests run in the browser and Moebooru requests on the server. Favorite sync imports up to 1000 board favorites and writes Tanaka favorite changes to the board. Tanaka Favorites lists favorites from every board. | Verify Danbooru2 browser writes with a real key. Add password change with re-encryption. |

The Danbooru2 fixtures cover the public post and autocomplete shapes. Pools,
artists, comments and other zen-bridge types can be scoped as their
corresponding features are defined.

## Offline browsing

| Area | Current behavior | Open work |
| --- | --- | --- |
| App startup | The production build precaches the shell. Navigation falls back to it when the network fetch throws. | Repeat cold reopen on localhost or HTTPS after a successful online visit. Include installed PWA on physical iPhone and a direct post link. |
| Public post metadata | Network-first cache for eligible guest JSON from the built-in board hosts. Covers post details and unfiltered numbered gallery pages by exact URL, with a combined cap of 40 responses. A thrown fetch falls back to cache. HTTP error responses pass through. | Repeat production-browser checks for hit, miss, eviction and upstream HTTP errors with the updated adapter. |
| Search and position | The gallery starts with numbered pages when the browser reports offline. Cursor pages, filtered or sorted results, and tag autocomplete are outside the worker cache. | Verify how a previously visited gallery behaves after a cold reopen, including a cached numbered page, a cursor-based view and a filtered URL. An online visit that fetched only cursor pages may leave the offline start without a matching response. Decide whether to retain recent public result sets and how to represent stale or missing results. |
| Images and previews | Media relies on the browser's normal cache. The worker stores post metadata and does not actively retain media. | Board media can still load during a Tanaka-only outage. Verify that distinction in a production browser. |
| Account data and writes | Public browsing of built-in boards can work without the Tanaka API. Profile board settings are loaded after authentication. Session, albums (including share links), history, pins and favorites depend on the API. There is no persistent offline write queue. Activity writes are best effort and failures are dropped. | Decide whether offline should extend to account data and writes. If so, define account isolation, clearing on sign-out, and retry and conflict behavior before storing private data locally. Verify unavailable states and recovery on reconnect in the public browsing milestone. |

Prior verification recorded in the technical notes covers production localhost
offline reopening of the gallery and a previously loaded detail. It does not
establish offline image availability or behavior on physical iPhone.

## Other functional gaps

| Area | Current behavior | Open work |
| --- | --- | --- |
| Albums | Account-scoped creation, browse, add/remove items and creation/revocation of a public read-only link are wired end to end. Covers stack up to three newest posts. Mixed-board previews are fetched from the upstream APIs. Shared albums include all items, since board keys are public addresses. | Album rename, deletion and manual ordering have no corresponding API. Decide which management actions belong in scope. Check unavailable posts and failure of one upstream in a mixed album. |
| Account lifecycle | Registration, sign-in, sign-out and session lookup are wired. Sessions and credentials are persistent with Postgres and a stable application key. There is no separate profile page: the mobile Home sheet and the desktop account popout show the account and sign-out. Preferences manages image boards. | Password recovery, password/profile changes and account deletion have no routes. Display and content preferences are not designed yet. |
| History and pinned searches | Signed-in Recents shows the last 50 distinct searches and viewed posts. Pinned searches retain board and filters and rerun when opened. | No history clear/delete endpoint. Pins inherit the fixed board set and online-only behavior. |
| Pools, artists and tags | Pools link to ordered galleries. Artist and tag detail routes are placeholders. Tags already work for query entry and links from post details. | Define the read flows and upstream support for each feature before adding routes to the board contract. |
| Deployment and compatibility | Container and deployment configuration exist. Technical notes record browser automation and fixture-backed Postgres checks for existing behavior. | Verify public reads from the deployment host and repeat the outstanding physical iPhone mobile checks. |

## Suggested sequence

1. Verify direct guest reads from a deployed browser, including tag suggestions,
   pagination and mixed-board albums.
2. Define offline support for those public read paths and verify the shell,
   previously visited metadata and selected media through cold starts and
   reconnects. Test on desktop and a physical iPhone separately.
3. Exercise the adapter boundary with a second API family. Complete the
   Testbooru favorites list as an independent account feature. Decide the
   scope of the remaining account, album and discovery work separately.
