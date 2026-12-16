# Navigation

## Desktop page height

**Observed.** On desktop, short pages and the post page scrolled by 80 to
120px with nothing below. `main` had `min-height: 100svh` as a content box
plus the header's 80px padding, and pages kept the 7 to 8rem bottom padding
that clears the mobile pill. The sign-in page added its own full-height
minimum inside that padding, and the hidden SVG holding the star gradient
added 1px below `main`.

**Implemented.** From 1025px `main` is a border box, `.page` and sign-in end
with 3rem, the post page with 1rem, and the gallery with the sticky panel's
0.5rem. Sign-in subtracts the header from its minimum. The gradient SVG is
fixed. Mobile keeps the pill clearance.

**Verified.** In Yab at 800px high: Help, Pools, Albums, sign-in and an empty
gallery are exactly the window height. Preferences and long posts scroll
only by their content.

## Keyboard shortcuts and focus

**Controls (2026-12-12).** The catalog combines defaults with per-action
overrides stored in `tanaka-shortcuts`. An empty list explicitly unbinds
an action. Removing the override restores the default. The dispatcher,
sheet, palette, sequence hints and shortcut titles all use effective keys.
The editor still shows assignments when dispatch is disabled. Pins and tag
polarity use the same dispatcher while their respective controls have focus.
Single-key suppression checks the first stroke. Number keys use physical
positions to match Czech layouts. See [the editor rules](../keyboard-shortcuts.md#customization).

**Implemented (2026-12-06).** The key set of
[Keyboard shortcuts](../keyboard-shortcuts.md), Danbooru's keys where Tanaka has
the same action. `modules/shortcuts.ts` holds the catalog (keys, label,
group) and one window `keydown` listener. Pages and components bind handlers
to catalog ids with `useShortcuts`, which binds on mount and activation and
unbinds on deactivation, so kept-alive grids stop answering while a post is
open; later bindings win. Letters match `event.key`, digits, brackets and
`-`/`=` match `event.code`, with the key as a fallback when `code` is empty
(Yab's synthetic keys send none for symbols). Keys never fire in fields,
during composition or with an unlisted modifier; a handler returns `false` to
leave the key to the browser (arrows while unzoomed, ⌘C with a selection,
arrows on a focused video).

- **Global layer** (`shortcutLayer.vue`): q, w/s, b (`revealBlurred`, which
  leaves the saved blur choice alone), ⌘K, ?, ⌘Enter, the `g` sequences and
  the Go to hint after 400 ms, a polite live region shown as a toast, and
  focus to the page's `h1` after a keyboard navigation to another page.
- **Palette and sheet** (`commandPalette.vue`): one modal `<dialog>` with a
  combobox over a grouped listbox. Rows run catalog handlers through
  `runShortcut`, so the palette offers exactly what the keys do here.
- **Grid** (`postList.vue`): one Tab stop with a roving `tabindex`. Tab used
  to be taken by every tile, so the grid could not be left by keyboard. Tiles
  sit in `display: contents` list items with `aria-posinset`/`aria-setsize`
  and a description. Arrows with nothing focused enter the grid; a/d jump by
  the entries' pages (`paged`), loading the next page with the gallery's
  `load('more', 0, true)`, which may now run while a post is open.
- **Post view**: a/d step through `gallerySequence`, published by the grid
  when it opens a post. The step replaces the route and rewrites
  `galleryHandoff` (post, tile, and a `scrollTop` that shows the new tile), so
  back and the morph land on the last post viewed. ⌘C copies a PNG only when
  the ambient glow proved the board sends CORS headers, otherwise the link.
- **Search tags** (`tagSearch.vue`): one Tab stop; the arrow toward the list
  (down on desktop, up in the phone dock) enters it from an empty field.

**Verified** in Yab on desktop with synthetic keys (Safebooru, signed in):
arrows entered the grid and moved between tiles, Home and End reached the
first and the 30th post, Tab left the grid; d went to the first post of page
2 and a back to page 1, then to the top. Enter opened a post with the stage
focused; d and a stepped to the neighbours with “Post #…, 32 of 60”; z zoomed
to 1:1 and loaded `/original/`, v switched to the sample and back, 0 fitted,
t focused the first tag, Esc returned to the grid with the last viewed post
focused. `=` and `-` changed the columns, b toggled the blur, ? and ⌘K opened
the sheet and the palette, `g` showed the hint with the pinned search, `g r`
and `g p` navigated and focused the `h1`. The skip link appeared on Tab and
focused the current tile. In the tag list: ↓ from the empty field, e, Enter
to edit, Esc to restore, Delete, and ↑ back to the field. `]` from a board
outside the list went to the first listed board and `[` from there wrapped to
All boards; r on All boards opened a random yande.re post.

**Not yet checked:** f, shift+f, p, 1–9 and shift+p (left out to avoid writes
to a real account and board), ⌘C image copy, a physical Czech
keyboard, Safari and Firefox, the phone dock's ↑, iPad with a keyboard, and
screen readers (VoiceOver, NVDA).

**Recent searches (2026-12-06).** The empty field opens the signed-in user's
recent searches only through the history button beside the lens. This leaves
the arrow toward the added tags available as soon as the field gets focus.
On desktop, ↑ recalls queries newest first, ↓ steps back toward the empty
field, and Escape clears the recalled query. On the mobile dock, ↑ still
focuses the added tags. The history list uses the tag autocomplete's layout
and keyboard selection. Selecting an entry adds its tags to the current
search through the same path as confirming each tag individually. The current
board and criteria stay in place. Desktop arrow recall fills the field with
editable tag syntax and Enter submits it with the saved board and criteria.

**Verified.** Chromium with simulated activity and board responses covered
desktop history traversal, adding tags with the keyboard and mouse, keeping
the current board when adding tags, and guest tag suggestions. The simulated
phone viewport covered ↑ into added tags, touch selection from history, and
return to the gallery. Physical iPhone Safari remains open.

## History transitions, zoom and trackpad gestures

**Implemented (2026-12-06).** The browser's back and forward buttons now run
the same tile-to-post view transition as Tanaka's back button
(`installHistoryTransitions` in `galleryNavigation.ts`). A `popstate` flag
marks history navigations. A `beforeResolve` guard then starts the transition
when the post is the one last opened from the gallery, and restores the
gallery scroll position inside the update. Navigations started by Tanaka's
own back button are skipped, because they already run a transition.

**Changed (2026-12-06), every grid morphs to its posts.** Recents,
Favorites, albums and shared albums opened their posts with the tile morph
but came back with a crossfade. Only the posts gallery was kept alive. The
others remounted and fetched again, so no tile existed when the transition
took its new snapshot, and browser back and forward only applied between
`posts` and `post`. Now all five grids are kept alive (`App.vue`) and the
history guard applies between a post and the grid whose `fullPath` opened
it (`handoff.returnTo`). The cache is keyed by the account; signing out or
switching accounts drops it, while the account arriving at startup keeps the
open page. Watchers in a kept page keep running while a post is open, so
the album pages follow their `id`/`token` only while the route is their own:
the album page had reloaded album "12698141" from the post's id and come
back empty. Kept pages refresh in place when shown again: Favorites and the
albums on every visit, Recents on every visit except the return from one of
its own posts (`returnedFromPost`), so the returning post does not jump to
the front after the morph. The `popstate` flag ran after the router's own
listener and lost a race with its guards, so some back and forward steps had
no morph; it is now set from `router.options.history.listen`, which runs
before any guard. The picture frame inside the tile (`.post-frame`) carries
the transition name, so a tile lifted on hover morphs from its lifted size
as one element; with the name on the link, the morph started from the link's
unlifted box and the larger snapshot rippled into place.

Verified in desktop Chrome by reading the `::view-transition-group` keyframes:
the posts gallery, Recents, Favorites and an album morph tile to post and
back by the back link, and the gallery, Recents and the album by browser back
and forward (history calls run in the page). The returning group ends on the
tile's box. A lifted 102px tile starts at 1.63× (168px), its drawn size.
Recents shown again through the navigation picked up a post opened
elsewhere. Not yet checked: shared albums (same code path as albums), the
mobile pill's return and a physical iPhone.

Post zoom (`pinchZoom.ts`) scales the fitted image with a transform, so the
view transition still sees the fitted box. Two touch pointers pinch, one
pans. Trackpad pinches arrive as ctrl+wheel in Chrome and Firefox, or as
gesture events in Safari, and two-finger scrolling pans once zoomed.
Double-click toggles 2.5×, and Escape or **Fit** resets. Zooming in loads the
original file and swaps it in after `decode()`. The gallery grid accepts the
same trackpad pinches to resize thumbnails.

**Verified** in Yab on desktop with synthetic events:
- History back and forward both produced `::view-transition` animations.
- Double-click zoomed to 2.5× and loaded `/original/`.
- Wheel panning and ctrl+wheel zoom both worked.
- Escape reset the zoom.
- ctrl+wheel resized grid columns.

**Open:** real trackpad and iPhone pinches are still untested.

**Changed (2026-12-06).** With a mouse, one click on the image zooms to 2.5×
at the pointer and the next click fits it again, unless the press dragged the
zoomed image. The cursor shows zoom-in or zoom-out, and grabbing while
dragging. A mouse wheel zooms at the pointer; scrolling down an unzoomed image
still scrolls the page. The wheel is told from a trackpad by whole notches
(`deltaMode` lines in Firefox, `wheelDeltaY` in multiples of 120 elsewhere),
so two-finger trackpad scrolling still pans. Touch keeps double tap and pinch. While zoomed, `ui.immersive` hides the mobile dock, the
information button and the compact favorite. **Fit** is a zoom-out icon in the stage's
top-right corner that shows on zooming, on mouse movement and on a tap, and
fades after 1.8 s unless hovered or focused. On desktop the viewer spans the
full width: a fixed 24rem information column, and the image takes the rest.
**Verified** in Yab on desktop: one click zoomed and the next fitted, a
synthetic line-mode wheel zoomed in and back out with the matching cursor, Fit
hid after idling and returned on pointer movement; the stage measured 848px beside a 384px column
at 1280px. **Open:** the hidden dock and tap-to-show Fit on a phone.

**Fixed (2026-12-06).** Zooming back out to fit started its animation from a
different place than the zoomed picture. The inline style carried
`transform-origin: 0 0` and was dropped whole on reset, so the origin jumped to
the centre on the transition's first frame. The origin now lives in the
stylesheet. The resolution button in the information column called
`scrollIntoView()` on the sticky stage, which scrolled the page and pushed the
column up on desktop; it now scrolls only when the picture is out of view
(the phone layout). A 2px indeterminate line over the stage shows while the
shown picture or the original loads (after 160 ms, so cached files do not
flash it), and a note under the resolution reads Sample (with the sample size
when the board reports it), Loading original, or Original with a lit dot.
**Verified** in Yab on desktop at 1280px: the first frame of the zoom-out sat
next to the zoomed box (-176, -384, 1232px wide against -223, -448, 1327), the
column stayed at its offset after the resolution click, and the note went from
Sample to Original. **Open:** the scroll-to-stage path on a phone, and the
line during a slow original download (the test original was cached).

**Changed (2026-12-08).** Once the post has an original file of its own, the
quality line is a button that switches between the sample and the original,
the same action as the `v` key (`toggleOriginal`). It is not a button while
the picture or the original is loading, or when the post has no separate
original. The button keeps the paragraph's type, and its accessible name is
the label plus the action. **Not yet checked** with touch, mouse or keyboard.

**Changed (2026-12-06).** Click, double tap and the resolution button no
longer toggle a fixed 2.5×. They step: **full size** loads the original and
shows it at 100 %, one image pixel per device pixel (`width / (fitted width ×
devicePixelRatio)`); when the fitted picture already reaches that it only
loads the original. **Zoom in** to 2× follows only when 100 % was below 2×.
Then **fit**. Boards that report no size keep the 2.5× toggle. The cursor
names the next step (a 1:1 frame cursor, zoom-in, zoom-out), and so do the
icon and label of the resolution button (`actual-size.svg`). Pinch and wheel
reach 8×, or 100 % when that is further. `base()` now reads the untransformed
box from layout (`offsetLeft/Top/Width/Height` against the stage), because the
drawn box is mid-transition right after a zoom and gave the next step from a
wrong size. **Verified** in Yab at DPR 2: a 3957px original went 1 → 3.80×
(3955 device pixels) → fit → 3.80×; a 1112px original went 1 → 1.05× with the
original → 2× → fit; a click at 30 % of the picture stayed under the pointer.
**Open:** the custom cursor was checked by computed style only, and the touch
double-tap sequence on a phone.

**Fixed (2026-12-06).** A mouse wheel over the picture mostly scrolled the
information column and only sometimes zoomed. Chromium on macOS accelerates
the wheel and reports fractional pixel deltas (4.000244…) whose legacy
`wheelDeltaY` is not a multiple of 120, so the notch test took it for a
trackpad; and a 4px delta gave an almost invisible zoom step. The wheel now
counts as a mouse on line deltas, a 120-multiple legacy delta or a fractional
pixel delta, and as a trackpad on whole pixels or any sideways delta. The
choice holds for a burst until the wheel rests 200 ms. Each step zooms 1.2–1.7×
whatever the platform reports per notch, and the wheel pauses 250 ms at 100 %.
Where the stage is sticky (desktop) a mouse wheel over it never scrolls the
page; the phone layout still scrolls down from an unzoomed picture.
**Verified** in Yab with synthetic events: fractional deltas zoomed 1 → 3.805×
(100 %, held) and back to fit with `scrollY` at 0; scrolling down at fit was
consumed; whole-pixel deltas at fit were left to the page; a 120px delta
zoomed 1.52×; a trackpad delta while zoomed panned. **Open:** a real macOS
mouse in Safari and Firefox, and a real trackpad, since synthetic events
cannot carry the browsers' own legacy deltas.
**Observed** on physical devices: a mouse and a trackpad on macOS behaved;
Helium (Chromium) on Linux still only scrolled. Chromium on Linux reports
whole-pixel deltas sized by the display scale and the wheel (53, 96, 100…),
with no 120-multiple legacy delta. **Fixed:** a burst that opens with a step
of 40px or more also counts as a mouse, since a trackpad gesture opens with a
few pixels. **Verified** in Yab with synthetic 53px and 100px deltas (zoom in
and back to fit, `scrollY` 0) and 2–9px deltas left to the page. **Open:**
Wheels that send high-resolution steps below 40px still count as a trackpad.
**Observed** on the physical Linux machine in Helium: the wheel mostly zooms.
A very slow spin is still sometimes taken for a trackpad and scrolls; the
user accepted this as a compromise. If it needs work, keep a mouse decision
for a second or so after the last mouse burst instead of re-deciding after
every 200 ms rest.

**Added (2026-12-06).** A zoom dial (`components/zoomDial.vue`) in the manner
of a camera's zoom ring appears at the point a zoom goes to: the pointer, the
pinch midpoint or the click. A logarithmic scale (38° per octave, ±74°
visible) turns under a fixed mark on a dark band. Fit and 1:1 are marked (1:1
in lux); with a known size the other major ticks are percentages of the
original, quarter octaves between, otherwise multiples of the fit. The track
ends at fit and at the maximum. The readout under the mark shows Fit, a
percentage of the original, 1:1, or a multiple. The scale glides toward the
zoom in log space (70 ms time constant) and starts from the last settled zoom.
Every zoom the user makes shows it (`activity` in `pinchZoom.ts`; resets pass
`announce`), but not the reset on changing posts. It follows the point only
after it moves over 48px, stays inside the stage, and fades 0.9 s after the
last zoom or after a pinch ends. **Verified** in Yab on desktop: wheel and the
resolution button showed it, it hid after idling, and a zoom at the stage's
corner kept it 108px inside. **Open:** a pinch on a phone, where it should sit
between the fingers.
**Restyled (2026-12-06)** with the user, as a lit fighter HUD in the sunset
palette: strokes, labels and the readout take a vertical gradient (lux at the
top, primary pink toward the ends) with a two-radius bloom; 1:1 is a pale
gold with a diamond; the mark is a chevron; the readout is a glowing outlined
pill. The dark band became a strong radial shadow that fades to nothing behind
the arc. The SVG draws at 1.4× its viewBox, so it stays 150px inside the
stage. While it shows, it follows the mouse pointer between zooms; a pinch
still moves it only after 48px.
The shade then moved out of the dial into its own element beside the image
(`.zoom-dial-shade`) so it can `multiply` with the picture: blend modes only
mix within the nearest stacking context, and the dial's anchor makes its own
(translate, plus scale and opacity while it fades), where the shade had only
transparency to blend with. The desktop stage is sticky and so the context
that holds the image; on the phone layout the shade blends with whatever lies
under it, the image included. The anchor itself blends with `screen`, so the
strokes land on the picture like light. **Verified** in Yab: the shaded area
keeps the picture's texture under a blue-dark cast, and the strokes read
lighter over it.
Later the same day the dial spread out (radius 86, 50° per octave, ±78°
visible) with smaller labels (9 units), and the shade grew to 500×340 with a
gentler falloff. Major labels are multiples of the original (0.25×, 0.5×, 2×)
and the readout shows tenths (0.8×); 1:1 keeps its name. A label is dropped,
its tick kept, when it would sit within 0.4 octaves of one already placed
(1:1 first, then Fit). **Verified** in Yab by measuring label boxes over a
zoom sweep on a 3957px and a 1112px original: no overlaps (before the switch
to multiples); the look is left to the user's own check.
Appearing and leaving are staged: the chevron drops in, ticks draw out of
the arc (`pathLength="1"` and a dash offset) from the mark toward the ends at
1.2ms per degree (sped up from 3.2ms so a quick click zoom still sees it), labels follow, and the readout pops in. The delays come
from the angle at which the dial starts, so they do not drift while the scale
glides. The `is-entering` class lasts 340ms, so ticks that turn into view
later just appear. Leaving reverses it from the ends toward the mark, keyed on
the page's `dial-anchor-leave-active`, whose 460ms delay waits for it; the
shade fades last. Reduced motion keeps plain fades. Built and type-checked
only; the user checks the motion themselves.
**Fixed:** the exit still looked like a plain fade. In scoped styles Vue
replaces a whole selector with the inside of `:global(...)`, so
`:global(.dial-anchor-leave-active) .dial-tick` compiled to
`.dial-anchor-leave-active` and faded the anchor itself. The rules now name the
ancestor class without `:global`; the scope attribute lands on the last part
(`.dial-anchor-leave-active .dial-tick[data-v-…]`). Checked in the built CSS.
**Made compact (2026-12-07)** at the user's request: the dial was too large
and could get in the way. The readout now sits on the point itself and the
mouse cursor hides while it does (`is-dialing` on the image); near the
stage's edge, where the dial is pushed inside, the cursor stays. The arc is
turned over into a smile under the readout, its mark a chevron at the bottom
pointing up, lux at the bottom and pink toward the ends. It is smaller
(radius 64, ±52° visible, drawn at 1.15× instead of 1.4×), its viewBox is cut
to the band it uses (about 225×86px), and the type stays the size it was (11
and 12.5 units). Labels need 0.55 octaves between them. For a touch pinch or
tap the dial stands 56px above the finger instead, where the hand does not
cover it. The shade shrank to 340×190 and follows the dial. It fades after
0.8 s instead of 0.9 s. Type-checked and built only; Yab did not answer, so
the look and the pinch placement are left to the user's own check.
**Fixed** the same day: turned over, the track still drew with the dome's
sweep flag and rose from Fit up to the right; along the bottom of the circle
it now sweeps counterclockwise. The readout left the HUD for a plain `.glass`
pill in the page (`.zoom-dial-readout`): backdrop blur cannot work inside the
anchor's `screen` blend, so it is a sibling, placed from `dialLayout` and
labelled by `readoutOf`, both exported from `zoomDial.vue`. It shows the zoom
itself rather than the gliding scale. The shade is now only a band along the
arc: a radial ring around the arc's centre, cut by a conic mask to the ±52°
window. Built and type-checked; the look is left to the user.
Then polished: the pill is narrower (min 3.1rem) so it keeps clear of the
arc; the shade is strongest on the arc and cut off there, so nothing inside
the arc's circle darkens, and fades outward over about 80px; the cursor comes
back 420ms after the dial starts leaving (about three quarters of its ~560ms
exit), not at once. Built and type-checked; the look is left to the user.
