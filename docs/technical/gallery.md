# Gallery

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

**Changed (2026-12-06).** Albums, shared albums, favorites and Recents use the
same `PostList` masonry as the posts gallery, with its thumbnail size and
shape (`useGalleryLayout`). An entry can name its board, since these grids mix
boards. Albums read posts 60 at a time as the grid nears its end, report posts
that could not be read with a retry, and put the remove button in the grid's
overlay slot. A trackpad reports no pinch direction, so Shift+pinch stands in
for the vertical touch pinch and switches square and original tiles
(ctrl+shift+wheel, or a Safari gesture with Shift; not yet tried on a real
trackpad). Each of these pages has a compact appearance indicator opposite its
title (`GalleryOptions`) that opens the size, shape and blur controls
(`GalleryAppearance`); the posts gallery shows the same controls in its
sidebar and mobile layout popout. The size and shape refs live once at module
level in `galleryLayout.ts`: VueUse 8.9 did not sync two `useSessionStorage`
refs of the same key within a page, so per-component refs left the grid
deaf to its popout. VueUse 15 (since the 2026-12-06 dependency update) syncs
them, and the module-level refs stay as the single source. Returning from a post opened there morphs the post back into its
tile; see "Every grid morphs to its posts". Pins and album covers keep their
own strip and stack.

**Changed (2026-12-06), grid density.** The stored thumbnail size is the
widest a tile may be; the grid fits as many columns as that allows and
stretches them. Sizes between two counts drew the same grid, so dragging the
slider or pinching did nothing until a count changed and then jumped. The
size slider (`GalleryAppearance`) now steps through the column counts that
the 100–640 px range allows at the grid's width (larger tiles to the right,
a mark per count) and stores a size in the middle of the chosen count's span,
so it still adapts to the screen. While the slider, a touch pinch, ctrl+wheel
or a Safari gesture moves, `liveColumns` holds a fractional count: the grid
draws whole columns at that fraction of the width, centred, clips the outer
ones and drops the tile easing, so tiles follow the fingers continuously.
Releasing settles on a whole count with the usual 280 ms easing; a third of a
column toward the next count reaches it, and the ends give a little. Ctrl+wheel
settles after a 160 ms pause. The shape switch is a pair of small glyph radios
beside the slider's title, and the `GalleryOptions` pill draws the column count
inside the shape glyph. Verified in desktop WebKit (Yab) with synthetic slider
input, ctrl+wheel and two-finger `TouchEvent`s; not yet tried on a phone or a
real trackpad.

**Changed (2026-12-06), zoom and restore without reshuffling.** Drawing a
fractional count reflowed the masonry at every whole step, so tiles jumped
between columns mid-pinch. A trackpad pinch was also handled only while the
pointer stayed over the grid, so the browser could take over halfway and zoom
the page, and the per-frame reflow scrolled the page through the resize
anchor (worst beside the Recents sidebar). Now the grid scales its current
layout around the pinch point (or the middle of the screen for the slider)
with a 160 ms ease, and lays itself out for the next count only half a column
past the current one, so at most half a column stays empty. Each step and the
release use `settleTo`: the tile under the fingers stays where it is drawn,
the other tiles are drawn where they were for two frames and then glide to
their new places (280 ms on release), and tiles that were off screen fade in.
A ctrl+wheel or Safari gesture that starts over the grid is caught on
`window` until it ends, wherever the pointer drifts. The size model reaches
`PostList` only after the parent renders, so `settleTo` computes the target
layout itself to find the anchor.

Loading earlier pages after a restore rebuilt the masonry from the top, so
every tile on screen changed column and slid. `masonry` now takes the previous
`Placement`: at the same column width, placed posts keep their spot, later
posts go to the shortest column, and earlier posts stack upward. Tiles are
drawn relative to the layout's origin (`--origin` as their `top`), so when
posts arrive above only `top` and the scroll position change and nothing
animates. When the block that begins the results arrives (`start`, or an
entry on page 1, since a cursor query cannot rule out newer posts), it is
stacked so the columns end level: a common top line, posts moved and swapped
between columns to fit it, and the remainder spread over that block's gaps.
That block is above the screen when it arrives. Verified in Yab on Danbooru:
restoring on page 6 and scrolling to the top moved no tile relative to the
others (0 of 641 samples) and ended with level column tops and 12–15 px gaps;
a 1-to-4-column trackpad pinch stepped through each count and kept the focal
tile within its scaled position; a pinch drifting onto the sidebar stayed with
the grid. Not yet tried on a phone or a real trackpad.

**Changed (2026-12-06), zoom drawn by script.** The first version of that
zoom still stuttered: tiles followed the gesture with a 160 ms CSS ease, but
each step and release started from the computed position, not from where the
lagging tile was drawn. On a phone, half a column with no hysteresis let
trembling fingers flip between two counts, so tiles showed in two places.
Grids other than the posts gallery are short and had browser scroll anchoring
on (`.gallery-results` disables it only on the posts page), so a shorter
layout cut the page under the scroll position and each step pulled the page
away. Now `place()` draws every frame of the gesture and of each glide from
one `requestAnimationFrame` clock (ease-out cubic, 200 ms per step, 280 ms on
release) and tiles have no CSS transition meanwhile. Each step takes the
tile boxes as drawn. A step needs two thirds of a column, so coming back
takes a third more. The point under the fingers, as a fraction of the focal
tile's height, stays at the same screen position across steps and release.
The grid holds the tallest height of the gesture and `overflowAnchor` is
`none` on the document until the glide ends; then the height goes, after a
smooth scroll if the reader is past the end of the shorter page. Near the top
of the results the scroll stops at 0, so the focal point can drift there.
Verified in Yab with ctrl+wheel and two-finger `TouchEvent`s: the pointer's
fraction of the focal tile stayed constant through 2–3 steps away from the top;
a touch pinch from 8 to 2 columns stepped through every count with no tile
moving back and forth on three consecutive frames; 40 alternating wheel
steps right after a step changed the count once; zooming out at the bottom of
Recents ended at the end of the shorter page with one smooth scroll. Not yet
tried on a phone.

**Changed (2026-12-06), slider anchor.** On Favorites a single slider step
at the top of the page scrolled far down. With no fingers to follow, the
slider anchored the tile nearest the middle of the screen, so a grid whose
start was on screen followed that tile down. When it anchored at the grid's
top edge instead, it picked the tile nearest the middle of that edge, often
the second post, which drops below the first in fewer columns. The slider and
keyboard now scale around the top left of the grid's visible part (below the
fixed desktop header) and anchor on the first post in reading order that this
line crosses. Pinches keep the point under the fingers. Verified in Yab on
Favorites: from 8 columns to 1 and back at the top of the page the scroll
stayed at 0 and the first post at the same place; scrolled in, the post at
the header line kept the same point at that line.

## Grid blur cost

**Changed (2026-12-10), badge glass and fit backdrop.** Each blurred tile
carried a `backdrop-filter` on its hidden-preview badge and on the Deleted
label, and every picture shown whole (`fit`, used by in-gallery dtext
previews, not only PNGs) drew a second full-size copy blurred 14px behind it.
The badge sits on an image that is already blurred, so the backdrop blur added
almost nothing, yet the browser re-sampled it on every scroll frame. Both
badges are now a solid 72% tint, and the backdrop copy is gone; the picture
fills the frame by `object-fit: contain` over the dark frame.
**Implemented** in `post.vue`. **Verified:** `npm run typecheck`, `npm run build`
and `go test ./...` pass. **Open:** on a physical iPhone, scroll a grid of
blurred tiles and a whole-picture preview, and compare the scroll and the
badge look with the previous glass; the look change is intended but not yet
seen on a device.

**Changed (2026-12-10), blurred tiles wait for the pointer.** A censored tile
(`post.vue`) first loads its preview, not its sample. When the pointer rests on
it for 250ms, the sample is fetched into the browser cache with `new Image()`;
the tile then swaps to it, before the existing 520ms hover reveal. A sweep
across the grid cancels the timer and loads nothing. Revealing via Show
blurred or changing the ratings also loads the sample through the normal
path. Reason: on Danbooru the sample of a small PNG is the original file
itself (`large_file_url` equals `file_url`), so hidden tiles of those posts
were downloading whole originals.
**Implemented** in `post.vue`. **Verified:** `npm run typecheck` and
`npm run build` pass. **Open:** on a phone, check that the preview-to-sample
swap on hover causes no visible flash or blank frame, that touch taps reveal
as before, and that a hover on a blurred preview of a large image still looks
acceptable at 2× density.

**Fixed (2026-12-10), the sample swap replays the reveal.** The swap from the
preview to the preloaded sample remounted the `<img>` (`:key="source"`), so the
new element had no blurred state and the unblur transition never ran; only the
dot screentone faded on its own timer. The element is now kept and only its
`src` changes, and the loaded state is kept for a swap to the preloaded sample,
so the picture does not dip. **Verified:** typecheck and build pass.
**Open:** on a phone, hover a blurred tile and confirm the picture unblurs with
the dots, with no visible swap.

**Tried (2026-12-10), decode before the swap.** The preloader now waits for
`image.decode()` before marking the sample ready, instead of `onload`, so the
tile swaps to a decoded picture. Whether the flash under the dots is gone is
not yet confirmed; check on a phone. **Verified:** typecheck and build pass.

**Fixed (2026-12-10), keep the sample once it has shown.** A tile loaded
unblurred already holds its sample, but the swap rule only knew about samples
the pointer had preloaded, so turning blur on swapped it down to the preview
and the picture was fetched again. A sample that loads now marks the tile ready
(`onLoad` in `post.vue`), and a blurred tile keeps showing it. **Verified:**
typecheck and build pass. **Open:** on a phone, toggle blur on a loaded grid
and confirm no swap or refetch.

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

**Verified:** typecheck and build pass; the rest pose was checked by rendering
the reconstructed heap beside `failer.svg` in headless Chrome. **Not verified:**
the animation in a browser, the layout on a phone, or a physical iPhone.
**Open:** the blink still uses the fixed palette even when the loader is tinted,
and the action row's height (`--size-l`) should be checked against the rendered
button.

## Posts link returns to the top, and the grid's icon (2026-12-15)

**Observed.** On the posts page, pressing the Posts link did nothing: the link
targets the same route, so the router ignored it and the grid kept the
position it was restored to. The `more.svg` glyph (three dots, 15 × 3 viewBox
with `preserveAspectRatio="none"`) sat in a 1.25em square through `.button img`,
so the dots stretched into tall ovals in the tag menu buttons; the user saw
the same stretch on the viewer's floating button on a phone.

**Implemented.** `navigation.vue` treats a plain click on the Posts link while
already on `posts` as a scroll to the top (smooth, or instant under reduced
motion). It calls `preventDefault`, so the query and any search stay as they
are, and the tooltip reads "Back to the top" there. Modifier clicks still
open a new tab. The saved position is the one the router records for the page;
the next scroll event replaces it with the top. `more.svg` drops
`preserveAspectRatio="none"`, so the dots keep their shape and centre in the
square. `back.svg` (20 × 18) has the same attribute and is left as it was.

**Not yet checked.** Mobile dock on a phone and a physical iPhone: whether the
scroll reset wins over the sheet's resting height. Keyboard activation of the
Posts link on the same page, with the tooltip shown by focus.

**Fixed (2026-12-15, second pass).** The first version did nothing. Vue runs
RouterLink's own click handler before the component's `@click`, so the router
had already prevented the default when `plainClick` checked
`!event.defaultPrevented`. `navigation.vue` now checks the button and modifiers
itself. Separately, the rating picker's on toggles lost the shared `.is-on`
wine tint (`base.css`): the icon's own rating colour is the state, as the
named exception in `design-system.md` now says.
**Open.** Still to check by hand: the scroll on a phone and in the Safari
installed PWA.

**Changed (2026-12-15, third pass).** Scrolling to the top only reached the top
of the pages already loaded, and the grid then loaded earlier pages above it,
which read as a jump that went the wrong way. The Posts link on the posts page
now runs the search again from its newest results: it drops `page` from the
query, which re-runs the grid through `retryPosts()` when the query was already
the same. Its tooltip reads "Newest posts". The search button's tooltip and
label say "Search again" while the criteria match the applied search, and
"Search" once they differ. **Open.** Check on a phone that the grid's loader
replaces the saved position and that a saved page in the URL is dropped.

**Changed (2026-12-15, fourth pass).** The grid keeps its position per search in
`sessionStorage` (`tanaka-gallery-position-v1:`), and `begin()` restored it, so
running the search again still started at the saved page. The Posts link now
sets `uiState.postsFresh` before it drops `page`. The grid's watch reads and
clears that flag, removes the stored position for the search and any pending
save, and starts at page 1. **Open.** Check on a phone: Posts from a deep saved
position, then back from a post, which should restore the position saved after
the fresh start and nothing older.
