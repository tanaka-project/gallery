# Gallery

## First visit

With empty storage, a guest opens Danbooru with rating:g. The gallery
checks returned ratings before adding single-board Danbooru results to
the grid. Explicit rating metatags take precedence. Board ratings are
labels provided by the source. Moebooru combines General and Sensitive.
Existing preferences, explicit links, albums and direct post links do not
inherit a new restriction. The guest notice on the plain General-only
Danbooru home page floats above the bottom controls, hides while a
panel is open, links to Content & filters and remembers dismissal.
Keep the rating caption on one line during hover and keyboard focus.
Check that Sort by stays at the same height when cycling all four icons.

Check with a clean profile and mixed g/s/q/e fixtures, dismiss the notice,
reload, and compare with a saved General + Sensitive preference. Check
the narrow layout and return from Preferences with the mobile pill.

## Masonry, pagination, and preserving position

The virtualized masonry layout saves the visible post ID and
its pixel offset in tab-local session storage, keyed by board, tags, and
filters. When a short result list has fewer posts than the grid's preferred
column count, the extra column stretch is capped so tiles stay within the
visible viewport height without shrinking below the normal column width; full
grids and tall strips keep their full column width untouched. ID-ordered queries use Danbooru's before and after cursors to restore
the anchor. Ranked queries use the saved page and check adjacent pages for the
post. The gallery can prepend and append results, compensating the scroll
position when it adds cards above the viewport. Existing numbered links still
open their requested page. Gallery-to-detail transitions retain the gallery
and its position.

Show the monochrome “To Be Continued” arrow at the inline start only after a nonempty grid
reaches its last page. Loading, failures and empty searches have their own
feedback. Keep the arrow transparent with only the outline and hand lettering
in `--line`. Its accessible name is “End of results”.

A page number drifts as new posts arrive. In `pages/index.vue`, check
cursor eligibility before restoring. Explicit later pages, aggregate
searches and ordered pools need numbered pages. Test a deep return after
new posts arrive, then load in both directions. The original anchor should
stay at the same viewport offset.

Search & filters defaults to hiding posts without a tile image (`hidePictureless`
in `modules/preferences.ts`, using `hasTileImage` in `modules/postMedia.ts`)
in the main gallery only; favorites, albums, pools and direct post links still
show them. Cursor pagination keeps the unfiltered boundary post IDs (`firstRawId`,
`lastRawId`) so hiding edge posts never stalls or repeats a cursor window, and
`load()` advances past up to five consecutive pages emptied by client filters
before treating the feed as ended. Check toggling the setting off and back on,
scrolling through a banned-artist or hidden-heavy query in both directions, and
jumping via the archive scrubber.

Keep existing masonry placements at the same column width. Prepend above
the layout origin and compensate scroll. Rebuilding from the first row
reshuffles visible tiles. Check that the top levels out on reaching page
one. The slider and keyboard anchor the first tile crossing the visible
top edge below the header. Pinch anchors the point under the fingers.
On Favorites, zoom from eight columns to one and back at the top. The
first tile should remain at the top.

Capture the post key and fractional point once per gesture. During a pinch
float the same tile and overlay above the grid at the touch midpoint or
trackpad focal point. Keep its slot reserved and preserve the order. On
release glide to that slot, allowing longer for greater distances. Reduced
motion settles immediately. Page boundaries still limit scroll.
Check a long pinch in both directions deep in the results on touch and trackpad.
Start over a small, hover-enlarged edge tile and cross a column threshold
immediately. The picture should ease out of its hover zoom around the original
pivot while the link follows the pinch.
Apply the latest preview once per frame, render and anchor from the same
placement, and save the shared size only on release.

Only the visible grid handles resize previews and scroll compensation. Cached
grids keep their placement until reactivation. The slider and grid share the
same limits, including short results. After release the fill springs visually
without driving further column changes. Check Posts, Favorites and Recents
at different depths, then return and drag quickly in both directions. The
fill, selected dot and column count should agree after release. Also switch
pages during a glide and check that the old grid never scrolls the new page.

## Starting over from Posts

A plain click on Posts while already on the gallery drops `page`, keeps
the filters and starts at page one. Modifier clicks retain native behavior.
Scrolling to the top alone only reaches the earliest loaded page.

`navigation.vue` sets `postsFresh` before navigation and calls `retryPosts()`
on duplicate navigation. The grid consumes the flag once, cancels the
pending save and clears that search's stored position before `begin()`.
Otherwise the delayed write can restore the old page.

**Open on phone and installed Safari.** Start deep in a saved search,
press Posts, then open a post and return. Check the URL and confirm that
only the position saved after the restart returns.

## Appearance control

One control serves every post grid: Posts, Favorites, own and shared albums,
a pool and Recents. A page asks for it with `useAppearanceControl()`
(`modules/galleryLayout.ts`) while it is on screen, and kept-alive pages give
it back when they leave, so the control lives in the app's chrome, not in
each page. On the desktop it is a pill in the header beside the account chip,
as tall as the chip, and it hides on a post. On the phone it is a corner
button beside the dock. Both open `galleryAppearance.vue`. The Pools list
keeps its own sidebar, which only blurs pool previews.

Blur lives here alone as a threshold curtain (`blurCurtain.vue`: Off, Explicit,
Questionable & Explicit, Except General, All) backed by `blurredRatings`. The
search's rating strip only includes or excludes ratings, and Recents, a pool
and a shared album have no search. The pill shows four monochrome rating icons
under a miniature frosted curtain for the active threshold, and keeps one width
in every state. While B shows everything, the icons give way to the bound key
and "Blur again" in salmon, and the curtain in the popout clears to a salmon
outline. The phone has no key, so its button slides out a salmon eye instead.
The wheel over the pill steps the column count.

**Simulated.** Yab desktop: the pill in the header on each grid page, absent
on Albums, Pools and a post, back after returning from a post. A 390 px frame:
the corner button, its popout and the chevron turning. **Open on phone.**
Check the corner button against the dock and the search sheet in physical
iPhone Safari.

## Grid blur cost

A blurred tile should not fetch a larger sample merely because the pointer
passes over it. Decode the sample before swapping it in. Keep the loaded
sample when blur changes so toggling blur cannot trigger a downgrade and
another download. See `components/post.vue`.

**Open on phone.** Check reveal for a flicker or replay when the sample
arrives. Toggle blur on a loaded grid and inspect requests for refetches.

## Loader failure and status layout

A network failure keeps the loader that was already on screen and sets its
`failed` prop, so the mark does not swap or change size. The failed mark is the
settled heap from the hand-drawn `failer.svg`: the stem stays, the nine row
segments fall, bounce and blink, and the table of rest positions in
`loader.vue` was measured from that file. Each segment pivots on its own centre
(`transform-box: fill-box`), since SVG elements default to the viewBox origin and
flung pieces upward. The fade mask is dropped while failing so the heap can spill
past the square box (about x -49 to 227 of a 150 box); the box itself stays
square. Every segment drops to the mark's own colour darkened
(`color-mix(in oklab, currentColor 60%, black)`), so a tinted loader keeps its
hue. Reduced motion holds the settled pose with no movement or blink.

Network failures (`BoardNetworkError`) on the index feed and the post page use
the failed loader. Other errors, including board refusals, keep the `Oops` tag.

`LoaderStatus` puts the mark, a two-line message and an action row in one box
of fixed size, so loading, failure, "Try again" and a changing message never
move the mark. The loading message is hidden visually but keeps its line and
stays available to screen readers.

Resolve the darkened SVG fill to a concrete colour before animating it.
In headless Chromium 159, aborting the guest Danbooru post request with
motion enabled crashed the renderer during the blink with the unresolved
`currentColor` mix. Check that the error remains interactive after 2 seconds.

The rest pose was compared with `failer.svg` in headless Chrome.
Check the animation and layout on a physical phone.
**Open:** the blink still uses the fixed palette even when the loader is tinted,
and the action row's height (`--size-l`) should be checked against the rendered
button.

## Gallery timeline and margin notes

Posts, Favorites and pool detail share the timeline and notes. Posts, Favorites, album detail and the Pools list share 1.5rem
desktop outer insets and column gap, independent of Timeline and notes.
Keep the Pools grid flush with its results column. Center
1rem notes in that gap. Mobile keeps 1rem on each side across column changes.
The Appearance popout remembers two browser-local choices.

Timeline defaults on. Hide the document scrollbar only while an interactive
rail is mounted. With Timeline off, offline or otherwise unavailable, retain
the native scrollbar and show saved stops and the return tick on its left.
Keep standalone ticks visible on touch after idle. Don't fetch archive bounds
with Timeline off. Use UTC for margin labels, bookmark dates and board jumps.

Margin notes add bookmarks, date or score labels, highlights (favorites,
gaps and high scores, the default), then optional tag art and flourishes.
Preview each step while dragging and save on release. Off hides bookmark
stops too and returns the left edge to ordinary tile holds without deleting
saved marks. With both off, remove the extra mobile insets only. Check vertical
dates on the first tile of an unfiltered gallery and on later boundaries.
Auto uses quarter hours when the first sample spans less than an hour.

Favorites use the entire ordered search response. The private search returns
`timelineAt` in UTC milliseconds from the active sort (save or upload).
Imported save times may be estimates. Fall back to one-based ranks when
any date is missing or the span is under a day. Calendar tick opacity
reflects the number of items in the interval. Check both directions, gaps,
filters, offline mirrors and duplicate IDs on different boards. Keep save
milestones and English artist/character streaks to unfiltered save order.
Never mark every favorite with a heart.

Pool detail uses one-based positions in post_ids or the original numbered
board batches. Preserve holes and the old window on unsuccessful jumps.
Series keep the margin free of decorative sketches. Resume opens the viewer
at the last read post, even outside the loaded batch. Last read on the rail
only jumps in the grid. Resolve the saved post ID against current page order.
Signed-in readers share one pool_reading row per account, board and pool via
POST (lookup) and PUT (upsert) /tanaka-api/activity/pool-reading. Include it
in account exports. Guests keep the post ID in sessionStorage. Post recording
off and Private suspend both reads and writes. Check rapid swipes, switching
accounts, switching devices, Back, retry and hiding bookmarks. Manual marks use the gallery bookmark store
with distinct four-part collection signatures. Verify jumps across batches,
earlier loading, the return stop, and Timeline off for both grids. Last read
remains a standalone stop when Timeline is off. Resume near a Danbooru
batch boundary should include the preceding batch for backward swipes.
The viewer displays absolute ranks even when the swipe track contains just
one window. Test page 61, a missing page, and the short final batch.

In Posts, only ID cursor searches expose the archive handle. Start with 2005 to today
while resolving the first and last post dates for the current search. Reuse
known ends and fetch only missing ends with the original terms and ratings,
ID order and limit one. Keep up to 24 ranges for five minutes in the mounted
gallery. A failed bound lookup keeps the fallback. Check both ID directions,
a restored window missing both ends, a search change mid-request and a late
response during a drag. Apply new bounds after the gesture, reverse wave and
pending jump finish. A single UTC day only needs the readout and saved stops.
For complete results, show the scrubber when the grid can scroll at least
half a viewport beyond the visible area below the header. Recheck after
zoom and resize. Partial results may still need the full archive.

Pulling left continuously zooms the ruler around
the selected UTC date. Months appear between years, then days between months.
Center the overview and cap its height at half the viewport. Allow 7px per
day and, for complete results, 1px per 8px of scroll travel, taking the
smaller span with a 72px floor. Use the same projection for stops and grip.
During capture the zoomed ruler can span the viewport. Keep the hairline at pointer
height even outside the resting rail, moving the ticks beneath it at zoom.
The line reaches just past the physical pointer. Lift the caption out of
the way of a finger. Chevrons suggest pulling left. At full zoom, show
the cancel hint above the date (move both below a finger near the top), then enter Release to cancel 56px farther left. Leave
that state at 40px beyond full zoom. Scale these distances and the zoom
travel proportionally on displays narrower than 390px. Freeze the date
while cancelling. Keep the date, cancel hint and release pill mounted so
their opacity and scale can reverse mid-gesture. Release enters from above as the date exits downward. Never ease the line position
or delay the change in release behavior. Check release makes no board request and leaves the
return stop intact. Pull back right before releasing to resume seeking.
Within 25 degrees of either axis, only time or only zoom changes. Test an
L-shaped drag without releasing, slight sideways drift and a diagonal.
Smooth only the angle. At full zoom, 1 px and 0.25 px vertical steps should
move a visible tick consistently opposite the pointer on every event, with
no catch-up jump. Check both directions away from archive endpoints.
The idle handle and expanded ruler share date-keyed ticks and a single
pink hairline. At overview use quarter boundaries between years.
Fade in mid-month and five-day ticks before daily ticks. Stop at UTC days, the finest board jump. The curve
controls the visible length of each tick. Keep zoomed ticks through collapse.
Check that hover and keyboard focus extend the marks and show the current
date. Keep the invisible touch target full size. The active line pulses during a jump. Scroll updates tick lengths and vertical positions directly.
Use spring motion for hover and a horizontal glide for the stagger. Never
interpolate tick heights between the released and overview scales.
The pale coral date readout is centered on the active tick, gives way to the hover caption and fades after
scrolling. Keep the full pill one space-1 beyond the resting tick. Keep day,
month, year and clock in fixed tracks. Reserve the full collection count for
both rank fields in either writing direction. Check 9→10, 99→100, negative
scores and short versus long month names without resizing the pill. The deep coral return
tick matches the resting pink length and clears the readout. Score order uses a standalone readout without an archive handle.

/kitchen/sketches uses the same MarginInk renderer as the gallery. Check
the actual gutter beside the enlarged samples and cycle all four strokes.
The grid and sketchbook share sketchbookSamples.ts and SketchStudy.vue.
Check paired SVGs at narrow widths, vertical kana and rotated lettering.
Within a trigger, available forms have relative weights of 50 for drawings,
25 for Japanese lettering, 15 for other captions and 10 for kaomoji.
Choose the variant within a form by post seed.
Compare both drawings side by side. Keep the score motif choice independent
of the drawing parity. Among eligible single tags, tanaka_(fate)
takes priority and can draw a face, a signature or a comment. Chapter labels
use 78% opacity beside 62% sketches. The six bookmark
arrows use the saved UUID and post ID so they survive reload and reflow.
Date and score labels use a small SVG alphabet with alternating digits,
seeded glyph tilt and a gap after the divider. Keep the 116px chapter
clearance when adding formats. Unsupported characters fall back to text.

Margin sketches are decorative, seeded by board and post ID. Reserve room
for manual marks and chapter labels first. Then prioritize mirrored favorites
(coral hearts), chronological gaps over both a day and twelve median gaps,
high scores (apricot stars or crowns), rare tag sketches and occasional pen
swirls. With at least 12 scored posts, take the top 5% rounded up, excluding
ties at the cutoff. Place notes across the loaded window and only render the
visible slice. On paging, keep each placed drawing and its offset from the
seeded anchor by board and post ID. Updated statistics guide new placements.
Drop stale placements when posts leave the window or the query changes.
Check scroll reversal, append and prepend, including when a previously rare
tag passes 10%. Live favorites, blur and bookmark clearance still apply.
Skip tag hints on blurred posts. Exclude removed, hidden and pictureless
tiles from sketch placement and tag statistics, including failed samples
once the preview fallback also fails. Keep chapter labels and manual marks.
A deleted post with a working image can still have ink. Check recovery on
a successful retry. One stable draw per board and post admits Little extras
and Flirting on 1 in 5 eligible posts, all NSFW motifs on 1 in 6. Ordinary motifs win over extras and spacing still applies.

In Tag sketches, prefer search-specific
notes over combinations. Match positive terms against each post’s board
categories, without extra requests. A searched character can trigger explicit
variations even on small pages. A stable roll admits three in four, skipping
explicitly searched changes. For an artist, count separately per board,
artist and category (character or copyright). Require 100 categorized posts
and one tag on at least 25% of them. A guest tag appears on at most 2% of
the sample, or 1% at 250+ posts. This describes the loaded window only.
Test a missing category, a mixed-board search, blur and a query change.
Character and artist notes share the existing spacing and comment limits.

For ordinary reactions, count combinations independently and prefer
them over individual tags. Skip triggers at 10% or more of loaded posts or
when every part is explicitly searched. For example, searching cat_ears can
still show a rare cat_ears + sleeping pair. Within each tier prefer fewer
matches. Count tags across all results but draw only beside the first
column, including after a zoom or resize. Use a stable vertical anchor within the
middle 40% of each tile for sketches and highlights. Reduce the variation on
short tiles. Skip decorative notes on collision. Favorites, scores and gaps can still use
any column and shift to fit. Leave at least 0.8 visible grid heights between
decorations, two for the same trigger and four between Tanaka comments.
On desktop check both directions of hover for sketches and highlights in
all eligible columns. Brighten the note while retaining heart and score
colors. Lift the post without blocking bookmark clicks.
Check that cat_ears on one of 40 character results can draw a cat, while searching
cat_ears or reaching 10% frequency suppresses it. Check heart updates after
favoriting and after viewer return, narrow gutters, and reduced motion.

On touch, fade decorative sketches, ruler ticks and stops on an active timeline after idle. Standalone stops stay visible.
Fade the entire sketch layer over 520ms in and 800ms out with ease-in-out.
Sample the layer during scroll and settle, independently of SVG insertion.
Keep dates, bookmark arrows with their ribbons, and an 8px coral hairline.
Scrolling reveals both margins. A tap near the right edge wakes only
the ruler. A tap on the left wakes neither margin. Check entry and exit
fades for added and removed marks, including the expanded pill. On desktop use a mint marker cursor
with its hotspot on the chisel tip.
On desktop draw only a newly saved arrow, ribbon and hatching in sequence.
A successful mouse deletion in the margin runs the eraser along the same
zigzag path as its SVG mask. Restore the native cursor on movement, skip
the animation with reduced motion and never replay it on virtualization.
Touch edits instead pulse at the contact point, expanding through fade-out
with a plus or minus diagonally above the finger. Check reduced motion. Over a ribbon,
switch to an eraser with the hotspot on its bottom edge and animate the removal tooltip in and out. Suppress text selection on
the masonry while margin bookmarks are enabled and check long presses on iOS.
Click the left margin or hold for the configured delay to add a manual
mark. Check touch scrolling cancels the
hold and resizing preserves the fractional position on the left-column post.
Stagger the initial ticks outward from the grab height in both directions.
Zooming must reveal subdivisions without replaying the entrance. On release
recompute the wave from the last hairline and retract the outer ticks first.
Keep the radial backdrop centered on the right edge throughout.
**Simulated in WebKit.** A synthetic rail at 390 and 1280 px retained
readout dimensions across digit and month changes. Checked Home/End,
arrow keys, Escape, pull-to-cancel, a drag jump and the standalone Last
read stop (tap and click).

Never transition pointer height during capture. Check grabbing again mid-return,
Escape, reduced motion and motion off against light and dark tiles.
On iPhone, check with forward browser history available. A horizontal drag
from the edge can yield to system navigation. Start vertically before pulling
left, or grab slightly inward while the 44px target is awake. Never jump on
pointer cancellation. Verify this on hardware, separate from emulated touch.
Check that horizontal motion alone preserves February 29 and year boundaries in both
sort directions and that dragging right reverses the zoom.
After release, keep the loading line at its last position until
both board reads finish. Check that it settles once to the restored position
on success or back to the original results on failure. A cancelled gesture or
a release on the same day skips loading.
Release to fetch a matching window on the board, keeping
the original terms and ratings. Subsequent requests use the original query
and ID cursors in both directions. Check sparse results, empty dates, a failed
request, and the deep coral return tick after multiple jumps. The mint bookmark
and deep coral return tick stay on the edge as the active curve scrolls past.
Tap to show the date and icon, tap again to jump, or let the pill retract
after 3.5 seconds. On desktop and touch, collapse toward the tick at the right edge. Check the vertical center stays on the tick throughout scaling. Adjacent stops open together in a scrollable stack. Dragging over a stop
that overlaps the grip must still scrub. Click or hold the existing mark
in the left margin to clear it.
Restore by post ID and pixel offset, retaining the stops on failure. If a
manual mark would land outside the usable viewport after a device or zoom
change, center its fractional position instead. Keep Private marks across
toggling both controls off and back on while the same grid is mounted.
Refresh account marks on reconnect after session confirmation.
Keep the return position for the mounted search. Hide its tick within two
visible grid heights of the saved scroll offset in either direction. Show it
again farther away or when the original post is outside the loaded window. Mint bookmarks use the
gallery signature (board, terms, filters and combined board selection).
Signed-in bookmarks live in gallery_bookmarks and are included in account
exports. POST /tanaka-api/activity/bookmarks reads a search, PUT and DELETE
change one UUID at a time. Guests use local storage. Private sessions keep
only temporary marks for the mounted search. Check account changes, reload,
hover extension and deletion from overlapping pills. Ranked jumps look on
the saved page and its neighbours before reporting an unavailable post.

For sparse tags such as decantering, average timestamps by vertical distance
within 35% of a viewport on each side (up to 360px). Only the resting curve
uses this average. Check immediate reversal and exact post dates in the readout.
Check score ordering hides the handle and shows score markers instead.
