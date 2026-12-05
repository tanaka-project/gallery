# Tanaka technical notes

Update this file alongside implementation changes. Keep the symptom or
constraint, the reason for the approach, the verification, and any open check in
the relevant entry.

## Mobile pill and the scrolling sheet

**Observed.** On physical iPhone Safari, the mobile pill showed part of the
neighboring avatar and clipped the search icon. Safari's toolbar changing
height could move the pill, and the menu could oscillate when a slow drag
released near the half-open position. Another regression swapped Home and
Search in Chromium. Waiting for scroll momentum to finish could leave the
avatar or the search field visible after the sheet had already passed the dock.

**Implemented.** `client/src/components/pill/` selects panes by explicit mode,
centers them in separate layers, and measures the active pane with
`ResizeObserver`. In `client/src/components/theMobileInterface.vue`, the dock
tracks the visual viewport with a stable lower position as the toolbar
contracts. The search field is the same form control moved into the pill.
Opening Search changes the pill's width while keeping its vertical position.
A gentle release begins one return to the half-open position. A fast drag
past the dismissal threshold closes the sheet.

The displayed pill mode follows geometry independently of scroll completion.
Home switches to navigation when its dock reaches its resting height. Search
switches when the descending sheet reaches the top of the stationary pill.
Both modes can switch back when a drag reverses. A fully offscreen sheet can
close as soon as the gesture is released. Relying on `scrollend` for the
displayed mode reproduced the delayed transition.

**Verified.** Chromium and WebKit automation covered mode selection, resizing
the viewport, settling and dismissal, the return while dragging and during
simulated inertia, and reopening Search mid-transition.

**Open.** Repeat the toolbar and gesture checks in physical iPhone Safari.
Automation simulates the viewport changes and inertial scroll sequence. Check
with the toolbar expanded and collapsed, with the keyboard visible, and near
the half-open stop.

## Masonry, pagination, and preserving position

**Observed.** Saving a page number in the URL restored an offset into a live
result set. New posts changed which results appeared at that offset, and a
direct page link previously made the user click Previous to get above it.

**Implemented.** The virtualized masonry layout saves the visible post ID and
its pixel offset in tab-local session storage, keyed by board, tags, and
filters. ID-ordered queries use Danbooru's before and after cursors to restore
the anchor. Ranked queries use the saved page and check adjacent pages for the
post. The gallery can prepend and append results, compensating the scroll
position when it adds cards above the viewport. Existing numbered links still
open their requested page. Gallery-to-detail transitions retain the gallery
and its position.

**Verified.** Chromium automation covered both pinch directions, upward and
downward loading, reduced DOM size, returning from a deep detail link, and
reload after 20 simulated new posts. Testbooru's public API returned results on
both sides of a post ID. A post that has been removed or has moved beyond the
checked pages in a ranked query can still yield an approximate restore.
[Danbooru API pagination](https://safebooru.donmai.us/wiki_pages/help:api#queries)

## Board requests, challenges, and authentication

**Observed.** A fresh browser visiting Safebooru can get a response without
CORS headers while the upstream Cloudflare challenge is active. The browser
reports a network error, so the client cannot determine the original status
code from that request. In previous browser sessions, requests began
working after a clearance session had been established.

**Implemented.** Anonymous gallery reads and tag autocomplete use the public
board APIs from the client. The gallery retries transient network failures
after 1, 3, and 6 seconds and offers manual retry. Tag entry remains available
if autocomplete fails. Testbooru connections and favorites use the Go
backend. Tanaka sessions persist in Postgres and stored board API keys are
encrypted with the environment's `APP_KEY`. Board favorites are read back
from Testbooru.

**Verified.** Browser tests exercised the retry and autocomplete fallback
with controlled responses. Direct public Testbooru reads also worked.
Postgres integration tests covered private connections, activity and albums,
and session and connection behavior across a backend restart.

**Open.** Verify upstream public-read behavior from the eventual hosting
environment before moving those reads behind Go. The localhost-only Go
service and LAN client preview are development surfaces. Board account
connection and favorite writes currently cover Testbooru.

## Offline and LAN previews

The production service worker precaches the app shell and can reuse public
post metadata and unfiltered gallery pages. Account responses and tag search
results stay outside that cache. The production preview on localhost was
tested offline on the gallery and a previously loaded post detail.

For physical iPhone testing, the frontend can run a preview bound to a Wi-Fi
address and proxy `/tanaka-api` to the Go service on loopback. The preview
proxy uses the backend's loopback host for the upstream request. A plain HTTP
LAN address is intended for gesture and layout checks. Use localhost or
HTTPS when verifying the service worker.

## Go backend consolidation

On 2026-12-05 the Laravel Go module moved to `server/` and became the only
backend in the working tree. The PHP server, legacy Vite proxies, and PHP-only
test pages were removed. The Go environment file moved with the module and
stays ignored. The same Postgres database and application key are used, so
the directory move requires no data migration or key change.

## Docker and Render deployment

The Docker image packages the Vue build and Go binary on one HTTP origin.
GitHub Actions verifies changes to `neoslop` with an isolated Postgres instance
and a container smoke test. Render follows the branch after CI passes. The
Free service runs migrations in the runtime entrypoint before accepting traffic.
The same image can run behind an HTTPS reverse proxy on a VPS. The first
hosted deploy, public board requests, and custom domain remain deployment checks.
See [Deployment](deployment.md).
