# Gallery

## Masonry, pagination, and preserving position

The virtualized masonry layout saves the visible post ID and
its pixel offset in tab-local session storage, keyed by board, tags, and
filters. ID-ordered queries use Danbooru's before and after cursors to restore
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

Keep existing masonry placements at the same column width. Prepend above
the layout origin and compensate scroll. Rebuilding from the first row
reshuffles visible tiles. Check that the top levels out on reaching page
one. The slider and keyboard anchor the first tile crossing the visible
top edge below the header. Pinch anchors the point under the fingers.
On Favorites, zoom from eight columns to one and back at the top. The
first tile should remain at the top.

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

The rest pose was compared with `failer.svg` in headless Chrome.
Check the animation and layout on a physical phone.
**Open:** the blink still uses the fixed palette even when the loader is tinted,
and the action row's height (`--size-l`) should be checked against the rendered
button.
