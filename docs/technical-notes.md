# Tanaka technical notes

Update this file alongside implementation changes. Keep the symptom or
constraint, the reason for the approach, the verification, and any open check in
the relevant entry.

## Mobile pill and the scrolling sheet

**Preferences (2026-12-13).** The top back link was easy to miss. In a
recognized settings section the mobile pill now uses the viewer back icon and translucent pill (solid with transparency off)
to open the category list, including on direct links. The list retains
Search. The section replaces the mobile page title. Browser Back follows
history across sections. The page and pill share the section registry.
Verified with simulated Chrome touch at 320 and 390 px, including a scrolled
section, a cross-link, direct viewer settings, and gallery/search return.
Desktop title checked at 1025 px. Physical iPhone Safari remains untested.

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

## Visual system and the expanded Home sheet

**Observed.** Screens outside the gallery mixed the Figma styling with
unstyled native controls and a light PrimeVue sign-in card. The fully
expanded Home sheet parked the avatar 12px from the top, under the iPhone
status bar and over the username, and `.panel` was 40px wider than the
viewport because its padding was added to `width: 100%`.

**Implemented.** `client/src/styles/base.css` holds the shared pieces:
zero-specificity field styles, the control state machine (see "Control system
and app surfaces"), `.button` variants, `.segmented` and `.chip`,
`.page` layout, `.card`, `.popover`, `.notice` and `.empty-state`. Tokens for
surfaces, text and radii live in `color.css`. PrimeVue, PrimeFlex and
PrimeIcons were removed. The hand-drawn navigation icons in `client/src/icons/`
are intentional and stay as drawn. In `theMobileInterface.vue` the avatar now parks 16px below
the safe area, measured through a hidden element sized by
`env(safe-area-inset-top)`. Panel content is translated into the space
under it by `--panel-expansion` instead of changing padding, so the scroll
height stays stable during the gesture. Help and Sign Out flank the avatar
only once the sheet is expanded, and a shade appears behind the avatar when
the sheet scrolls further. Home pins show the first previews of each pinned
search from its public board.

On desktop the header splits Home into two popouts. The pin button opens
pinned searches only, since the header already shows the navigation. The
name chip opens the account popout with email, Help, and Sign out. Popouts
close on navigation, Escape, or a click outside. The separate `/profile`
page was removed and sign-in now returns to the gallery unless a redirect is
given. Sign-out goes through `client/src/modules/signOut.ts` on both layouts.
Board choice lives in the search card as chips, including All boards and a
link to Preferences, which holds board management. On mobile the chips scroll
sideways. The desktop search column is wider, and its pill shows Search as
active whenever pins are closed.

Every popout uses the spring from `client/src/modules/motion.ts`, through
`PopTransition` or the desktop `Modal`. Lists share `.list` in `base.css`;
dividers are straight inset lines rather than borders on rounded rows.

**Observed: missing previews.** Pin and album previews from Safebooru and
Danbooru failed while the same URL opened directly. `cdn.donmai.us` refuses
image requests without a `Referer`, and these images used
`referrerpolicy="no-referrer"` (Testbooru's CDN does not check). They now use
`strict-origin`, which sends only the Tanaka origin, so a shared album's token
in the path still does not leave the site. Verified in Yab by loading the same
Safebooru preview with each policy.
The favorite action and the compact button beside the mobile pill share the
star from the Favorites menu. The glass button keeps its dark background
so the sunset fill remains visible.

**Verified.** Simulated iPhone 13 viewport in headless Chromium with mocked
`/tanaka-api` responses, against the Figma frames for the Home overlay,
fullscreen Home, Search, results and post detail. Desktop at 1440px.

**Observed (2026-12-13).** Help and Sign Out sat in the sheet's content, so
once the sheet expanded they scrolled away under the shade almost at once.
The Preferences button above the tile grid left a gap in it: guests had two
tiles in a row of three, accounts five in two rows.

**Implemented.** Help and Sign Out are teleported into `#mobile-sheet-topbar`
in the chrome, between the shade and the dock, at the parked avatar's height
(`top: safe area + 1rem`, 3.75rem high). They show once the sheet is expanded
and stay while it scrolls. Preferences is the last tile of the mobile grid
again (3 tiles for guests, 3 + 3 signed in); the desktop header keeps it in
the account popout. Sign-in from an open page no longer replaces the page:
the router turns a visit to `signin` (or to a page that needs an account)
into a request that opens a dialog on desktop or the Home sheet on a phone,
and the page that asked opens after sign-in. A direct visit to `/signin`
still gets the page.

**Open.** Check the parked avatar and the Help and Sign Out row on a physical
iPhone with the toolbar expanded and collapsed, and that the row stays put
while the expanded sheet scrolls.

## Control system and app surfaces

**Observed.** The same state looked different from control to control. In the
search form the Off/Blur/On radios lost their orange gradient on hover, while
Original/Square kept it: the shared hover rule in `base.css` excluded
`aria-pressed` and `aria-current` but not `aria-checked`, and the scoped
selected rule had equal specificity, so bundle order decided. "On" had five
looks (gradient, tint, coloured text, inverted white, solid red on hover),
hover mixed 5 to 16% white, and the post page tile action existed in three
copies.

**Implemented.** One state machine in `client/src/styles/base.css` covers
`.button`, `.segmented` items, `.chip`, `.tile-action`, `.trigger`,
`.nav-link` and `.list-row`. Variant fills sit in `:where()` at zero
specificity and every state outranks them. Hover, open and press only change
a translucent layer drawn as an inset shadow, so it also lies over gradients.
The control `box-shadow` has one fixed shape of nine slots (top light,
lip, rim, layer, halo, drop shadow, ring gap, ring, ring glow) and states
change only slot colours. Shadows interpolate only pair by pair with the
same geometry and inset-ness, so swapping an outer `0 0 #0000` for an inset
halo made hover jump instead of fading. An exclusive choice (`role="radio"`
with `aria-checked`, `role="tab"` with `aria-selected`) gets the lit sunset
gradient and ignores hover. A single
toggle (`aria-pressed`) gets the wine tint. `.glass` is the one surface for
controls over pictures, where a toggle lights up instead of tinting.
`.on-gradient` inverts selection on the mode pill. Navigation only changes
colour. Original/Square, sort, board software and the search sections moved
from `aria-pressed` to radio or tab roles. Tokens for layers, fills, sizes,
spacing and motion are in `color.css`.

The header spotlight is now `client/src/modules/spotlight.ts`: one delegated
pointer listener gives every control in the hovered group (its parent, or a
`[data-spotlight]` ancestor) the pointer position, so the light spills onto
neighbours. The hovered control fades to full light in 220 ms and the rest
fade over 500 ms. Controls wrapped in their own components share a group
through `data-spotlight` (the post page's Share, Album and Favorite). Touch gets a short ripple from the tap point instead. `v-thumb`
(`client/src/directives/thumb.ts`) slides one lit thumb under the selected
segment and draws the sun under the current header link. The favorite star turns and sparks after the local queue accepts an add.
Removing turns it back without sparks. The menu briefly shows the same
gradient without changing saved state. Chromium checks used a simulated
session for the menu and local kitchen controls for the tile and glass
buttons. Real board sync and a physical phone remain untested. The background is a fixed sky with a
warm veil behind the header and grain; the mobile sheet's long, faint
gradient also has grain. Hidden previews get a screentone and an eye badge.
Tiles with gaps (desktop gallery, albums, Recents) have a hairline frame and
lift on hover by how small they are. A lift of 1.03 on every tile was too
much on large tiles and too faint on small ones, and the small ones are the
ones worth a closer look. `postList.vue` sets `--tile-lift-amount` from the
tile width over the window width: 0 from a third of the screen up (no rise,
scale or shadow), then rising on a fifth-power curve to 1 at a fourteenth.
The pages set the full values (4px rise, 1.75 scale, shadow colour). A
square curve to 1.6 lifted the middle sizes too much: the fifth power gives
1.03 at a fifth of the screen, 1.19 at 13.5%, 1.42 at a tenth and 1.55 for
the 112px tiles of Recents at 1280px (8 per row).
Only the picture frame inside the link (`.post-frame`, `pointer-events:
none`) is transformed; the link keeps its own box. A scaled link took the
pointer from any neighbour it covered, while a grown frame drawn over a
neighbour lets the pointer reach that neighbour. Tiles in the first and last
column grow from their outer edge (`--tile-lift-origin`), so they stay
inside the grid instead of covering the search panel or leaving the window.
Verified in desktop Chrome (at 1.49, before the steeper curve) with `elementFromPoint` across the
overhang on both sides: the gap, then the neighbour, never the lifted tile;
the frames of first, middle and last column tiles stayed inside the grid.
The appearance indicator (`galleryOptions.vue`) widens both shapes for a
two-digit count: "10" was 13.4px against 11.2px inside the tall shape.
Tiles are placed through `--tile-x` and `--tile-y`
as one translate; the frame scales around its own centre, or its outer
edge in the side columns. `.post-masonry`
isolates its stacking so
a lifted tile never covers a popout. Popouts (`.popover`, the header modal,
gallery options, the tag menu and suggestions, mobile gallery settings) use
the same glass as controls over pictures.

Nested rounded shapes stay concentric: a pill hugs its buttons with the same
gap on every side (header pill 4.8px around 44px buttons, mobile pill 8px
around 44px in 60px), list rows use the list radius less its padding, and the
one-item tag menu is a pill. The search field's lens is mirrored so its handle
points into the field. Its 44px buttons sit concentric with the visible
pill's rounded ends: 2px inside the 48px desktop field, and 8px inside the
60px mobile pill, whose 48px field is now a border box (it used to overflow
the pill by 10.8px and push the lens out to the right). Measured within
0.01px in both. The field's left button toggles adding tags as excluded
(it used to close search, which Escape and the pill already do). Since its
minus marks exclusion, removing a chosen tag uses a circled cross
(`assets/search/clear.svg`), and two or more chosen tags get a Clear all
under the list, its icon in line with the remove buttons.
Chosen search tags take their category colour;
categories come from suggestions, and tags from the address are looked up
once through the same autocomplete.

The post page glow samples the preview at 3 x 3 pixels through a canvas
(`modules/ambient.ts`) when the browser is idle and draws radial gradients
around the picture. Reading pixels needs CORS, so the preview is loaded
separately with `crossOrigin = 'anonymous'`; the visible image keeps loading
without it. A CDN that sends no `Access-Control-Allow-Origin` gets no glow.
The gradients fade out on an eased falloff, and a separate grain layer
(`--noise`, soft-light, like the sky) sits over the glow against banding.
The controls kitchen (`/kitchen/controls`) shows every control and its
target; the binding rules are in docs/design-system.md and the decisions in
docs/controls-review.md. (The older `/dev/controls` matrix was removed on
2026-12-13.)

**Verified.** Desktop in Yab against the dev server: the control matrix,
gallery, search panel and post page; the spotlight reported full light on the
hovered link, half on its neighbours and none on the current page.
`cdn.donmai.us` allowed the CORS read and the glow appeared. Simulated
iPhone 13 in headless Chromium: gallery, Home sheet, search and post page
with no console errors. `npm run typecheck`, `npm run build` (the matrix is
absent from the bundle) and `go test ./...` pass.

**Open.** On a physical iPhone, check the backdrop blur of glass controls over
the gallery while scrolling, the grain and sky during the sheet gesture, and
the cost of the glow sample. Check which other configured boards allow the
CORS read.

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
positions to match Czech layouts. See [the editor rules](keyboard-shortcuts.md#customization).

**Implemented (2026-12-06).** The key set of
[Keyboard shortcuts](keyboard-shortcuts.md), Danbooru's keys where Tanaka has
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

## Account security: proxy, cookie and sign-in limits

The plan and decisions live in [security.md](security.md); this records step 1.

**Observed (in the code).** The server trusted no proxy, so Laravel Go stripped
`X-Forwarded-*`. On Render, TLS ends at the proxy, so `SecureAuto` saw plain
HTTP and the session cookie most likely went out without `Secure`. Every
route throttle keyed on the proxy's address, which made the sign-in limit of
10 per minute shared by all visitors.

**Implemented.** `server/main.go` trusts the calling proxy when `RENDER` is
set (`TANAKA_TRUSTED_PROXIES` overrides it) and then always marks the session
cookie `Secure`. `loginAccount` uses `auth.Validate` and `auth.Login` and
counts failed sign-ins per email and address (5 per 5 minutes, cleared on
success) and per email (50 per hour). A refusal is a 429 with `Retry-After`.
Counters stay in the in-memory cache.

**Verified.** `go test ./...` with `TANAKA_TEST_DATABASE_URL` on the Neon
`dev` branch: proxy configuration, `Secure` with and without `RENDER`, and
login limits for several addresses behind one trusted proxy (one address is
locked out, another still signs in, success clears the failures).

**Staging (2026-12-13).** On the Render staging service the session cookie
carries `Secure`, so `RENDER` is set there. Trusting only the calling proxy
(`*`) showed the visitor as `10.27.102.5`: a request passes several internal
Render proxies. Trusting only the private networks then showed `::1`: the
proxy that calls Tanaka is on loopback inside the service, and its headers
were dropped. Trusting loopback as well showed `172.68.213.200`, a Cloudflare
address: Cloudflare sits in front of Render. Tanaka now trusts loopback, the
private networks and Cloudflare's published ranges on Render, so the visitor
is the last address in `X-Forwarded-For` outside them, the one Cloudflare
added. A test replays the staging chain. A Cloudflare Worker can forge the
address; only the per-address sign-in limit and the device list rely on it.
Cloudflare's ranges are copied into `server/main.go` and need refreshing if
Cloudflare changes them.

Verified on staging: the signed-in devices list shows the visitor's public
address.

**Open.** Repeat both checks on production after the release.

## Account security: signed-in devices

Step 2 of [security.md](security.md).

**Implemented.** `server/sessions.go` lists the user's unexpired rows in
`sessions` under a hash of the session ID. It signs out one device (deleting
its row) or all others (`DestroyOtherSessions`). Both rotate the user's
remember token and issue this device's remember cookie again when it had one.
Preferences › Account & security shows the devices by browser and system,
with the last activity and address. `readAccount` locks the vault when the
server no longer knows the user this device had signed in, so the key does
not outlive the session.

**Verified.** `go test ./...` on the Neon `dev` branch: one device signed out
while the others keep their sessions, a remember cookie fails after the
rotation, "Sign out all" keeps this device and its remember cookie, the
current device cannot be removed by its ID, and another account's ID is not
found. `npm run typecheck` and `npm run build` pass.

**Open.** UI check in two browsers. No test covers the vault locking on a
lost session.

## Account security: board credentials out of URLs

Step 3 of [security.md](security.md).

**Implemented.** The server's Moebooru favorite vote sends `id`, `score`,
`login` and `password_hash` as a form body; Moebooru reads them from `params`,
which merge the query and the body. Danbooru requests keep `login` and
`api_key` in the query, writes included. With the credentials in a form body,
Testbooru refused a favorite with 403, while the same favorite with them in
the query was saved: Danbooru's `SessionLoader` reads API credentials only
from `request.query_parameters` or an `Authorization` header, and a POST
without them is a cookie session that needs a CSRF token. A cross-origin
`Authorization` header needs a preflight, and a preflight carries no cookies,
so it cannot pass a Cloudflare challenge. The board client on the server
drops the URL from a transport error. The account form warns on `http://`
boards.

**Verified.** `go test ./...` on the Neon `dev` branch, with fixtures that
refuse a vote whose credentials are in the URL. `npm run typecheck` and
`npm run build` pass.

**Relay and User-Agent (2026-12-13).** Danbooru answers API clients with a
custom User-Agent (danbooru/danbooru#5455). Tanaka's server sends
`Tanaka/1.0 (image board browser)`. From a residential address, `/posts.json`
returned JSON on danbooru and testbooru for that agent and for
`Go-http-client`, a challenge for a browser agent on danbooru, and a
challenge on safebooru for every agent. On Render staging the relay returned
JSON for danbooru and testbooru and was refused by safebooru. Account
requests still go straight from the browser (see the decision in
security.md).

Verified (2026-12-13): favorites and comments on Testbooru with the
credentials in the query, and a Konachan favorite vote with the form body,
locally (Konachan refuses Render's address).

## Account security: confirming it's the owner

Step 4 of [security.md](security.md).

**Implemented.** Sign-in, registration and `confirm-password` record
`auth.confirmed_at` in the session (`server/reauth.go`). Routes behind
`recentAuth` refuse with 403 and `reauthenticate: true` once the proof is
older than 10 minutes. Signing devices out is behind it. The client's
`withConfirmation` opens the password dialog (the vault unlock dialog in a
"Confirm it's you" mode, which also unlocks board accounts) and retries once.

**Verified.** `go test ./...` on the Neon `dev` branch: a session restored
from a remember cookie gets 403 with `reauthenticate`, a wrong password keeps
it refused, the right one lets it sign devices out, and the proof survives
the session that signing out issues again. `npm run typecheck` and
`npm run build` pass.

**Open.** UI check of the dialog in confirm mode.

## Account security: passkeys

Step 5 of [security.md](security.md).

**Implemented.** `server/passkeys.go` with `go-webauthn/webauthn`: the
`webauthn_credentials` table and a random 64-byte `users.webauthn_handle`
(migration `2026_12_13_000010_passkeys`). Adding, renaming and removing a
passkey need a recent proof; removing one signs the account's other devices
out (`credentialsChanged`). Sign-in takes a discoverable credential and
counts as a recent proof; "Confirm it's you" accepts the account's own
passkeys. On the client, `modules/passkeys.ts`, a "Sign in with a passkey"
button and passkeys in the email field's autofill (renewed every four
minutes, before the five-minute ceremony ends), a "Use a passkey" choice in
the confirm dialog when the account has one, and a Passkeys panel in
Preferences › Account & security. A new passkey is named after the browser
and system and can be renamed. After a passkey sign-in, board accounts stay
locked until the password unlocks them (step 6 adds the PRF wrapper).

**Verified.** `go test ./...` on the Neon `dev` branch runs every ceremony
against `descope/virtualwebauthn`: registration (64-byte handle, PRF and
synced flags kept), a replayed registration refused, sign-in on a new
device, refusals for another origin and for no user verification, a
request without the page's Origin refused, confirmation, and renaming and
removal limited to the owner. Removal signs other devices out, and the
removed passkey then gets 404. `npm run typecheck` and `npm run build` pass.

**Open.** Browser checks: Safari and Chromium on `http://localhost:5180`, a
phone on staging. The LAN address cannot hold passkeys (the RP ID cannot be
an IP).

## Account security: vault v2

Step 6 of [security.md](security.md).

**Implemented.** A random DEK seals board secrets (`v2.` format, same AAD).
The vault password and each PRF passkey wrap the DEK; the wraps live in
`vault_wraps` (migration `2026_12_13_000011_vault_wraps`). A password unlock
of a v1 account migrates it: new DEK, every secret re-sealed, the password
wrap and the secrets stored in one transaction. Passkey sign-in and "Confirm
it's you" ask the passkey for PRF and open the vault when it has a wrap; the
unlock dialog offers a passkey that has one. A passkey added within ten
minutes of an unlock gets a wrap at once if its provider returns PRF at
creation; otherwise its row offers "Unlock board accounts". The PRF output
never reaches the server.

**Verified.** `go test ./...` on the Neon `dev` branch: a partial migration
is refused and leaves nothing, a v1 secret in a migration is refused, a
second device's migration and password wrap get 409, a PRF wrap needs one of
the account's own passkeys, replaces its earlier wrap and goes with the
passkey, and another account sees none of it. In Yab on localhost the real
`vault.ts` ran against an in-memory server: a wrong password migrates
nothing; migration re-seals both secrets and they open; a blob moved to
another board does not open; neither the password nor a secret reached the
server; a PRF wrap opens only with its own output and credential; a second
password unlock does not migrate again; the key restores from IndexedDB and
not after a lock (simulated, no authenticator).

**Open.** With a real authenticator: PRF at sign-in and at creation in
Safari and Chromium on localhost, and on a physical iPhone on staging.
Each device unlocks once after the update, since a v1 key is not restored.

## Account security: registration by mail link

Step 11 of [security.md](security.md).

**Implemented.** Registering with an email and a password mails a link and
makes nothing until the link's page is confirmed; a taken address gets a
"you already have an account" mail and the same answer. The new account's
email is verified. Pages opened from mail links act only on their button.
A password sign-in asks the browser to add a passkey without a dialog when
it supports conditional creation and the account has none.

**Verified.** `go test ./...` on the Neon `dev` branch. Every integration
test now registers through the mail (`registerThroughMail`, with the test
client sending the page's Origin on writes, as a browser does). The mail
test covers: no account and no sign-in before the link; one link a minute;
the link makes a verified account once; a taken address, in any case, gets
the same answer and one mail without a link. `npm run typecheck` and
`npm run build` pass.

**Open.** In a browser: registration end to end, and the conditional
passkey creation in Safari and Chrome with a saved password (it only
happens there, and silently).

## Account security: mail, and the shape of the users table

Step 10 of [security.md](security.md).

**Constraint found.** `DATABASE_URL` goes through Neon's pooler, which
keeps prepared statements on its server connections. Laravel Go reads the
signed-in user with `select "users".* … limit 1`. After a migration added a
column to `users`, every such query failed with "cached plan must not
change result type" (SQLSTATE 0A000) until the pooler dropped those
connections; a new server process did not help. On Render this would sign
everyone out with a 500 after the deploy. So: **do not add or drop columns
of `users`** (or of another table read with `select *` through the pooler);
keep new account data in tables of its own, as `email_verifications` does.
Changing a column's nullability keeps the result type and is safe (step 7).
On the Neon `dev` branch the column from the first try of
`2026_12_13_000013_account_mail` was dropped by hand.

**Implemented.** Resend mail (log without a key). A verification link
after registration and on "Verify" or a changed email in Preferences ›
Account & security › Account; a passkey-only account can add or
remove an email. "Can’t sign in?" on the sign-in card offers a recovery code
or "Email me a link". `/account/recover` sets a new password (password
account) or signs in (passkey-only), signs other devices out and opens
Passkeys. Security notices go to the verified address. "Start over" under
Board credentials resets a vault nothing opens.

**Verified.** `go test ./...` on the Neon `dev` branch
(`TestMailVerificationRecoveryAndNotices`, mail captured in memory):
registration sends a link to the page's origin; an unverified address gets
no recovery link; the link verifies once, from another browser too; a
forged origin is refused; unknown and known addresses get the same answer;
a second link within a minute is not sent; checking a link does not spend
it; a short password is refused without spending it; recovery signs in,
signs the other device out, the old password stops working and the new
one works; a used link fails; a notice goes out; a changed email is
unverified, the old address hears of it, a link for the old address does
nothing; a password account keeps its email; the vault reset clears the
wraps and sends a notice. `npm run typecheck` and `npm run build` pass.

**Update.** Mails are HTML in Tanaka's voice; recovery says "Set a new
password" or "Add a new passkey" by the account. "This was not me" in the
email-change notice puts the old address back (`/account/revert`). The test
also covers the revert: the old address returns verified, the link works
once, other devices are signed out and links to the replaced address end.
`MAIL_PREVIEW_DIR` makes the test keep the mails it sends as HTML files;
they were checked in Yab.

**Open.** The pages in a browser and the HTML mails in real mail clients
(Gmail, Apple Mail, Outlook), light and dark.

## Account security: no TOTP, removing the password, the vault password

Step 9 of [security.md](security.md); TOTP (step 8) is deferred.

**Implemented.** Preferences › Account & security › Account. "Remove" the
login password once a passkey signs in and opens board accounts; the server
refuses otherwise and says why. Removal signs other devices out and keeps
this one signed in. In Board connections › Vault security, set or change the vault password, which only opens
board accounts. A passkey that alone opens the vault cannot be removed.

**Verified.** `go test ./...` on the Neon `dev` branch
(`TestRemoveLoginPassword`): refused without a passkey and while only the
password opens the vault; a vault password is replaced only on request;
after a passkey wrap the password goes, this device stays signed in, the
other is signed out, the password no longer signs in and its wrap is gone;
the only passkey and the only vault-opening passkey stay; the passkey still
signs in. `npm run typecheck` and `npm run build` pass.

**Open.** In a browser: remove the password, change the vault password and
unlock with it, and a passkey-only account setting a vault password.

## Account security: recovery codes and passkey-only accounts

Step 7 of [security.md](security.md).

**Implemented.** Migration `2026_12_13_000012_recovery_codes`: `users.email`
and `users.password` nullable, `recovery_codes`, and recovery wraps in
`vault_wraps`. Sign-up offers "Create with a passkey" with the name alone;
the account gets a vault, a PRF wrap when the provider returns PRF at
creation, and ten codes shown once (copy, download, "I saved these codes").
Sign-in offers "Use a recovery code"; it spends the code, opens the vault
with the code's wrap, signs other devices out and opens Passkeys with a
prompt to add one. Preferences › Account & security shows how many codes
are left and makes new ones, which end the old ones. Accounts without a
password confirm and unlock with a passkey only.

**Verified.** `go test ./...` on the Neon `dev` branch: passkey sign-up with
a name only (no email, `hasPassword` false, default boards), a second
sign-up refused while signed in, the only passkey of such an account kept,
no password confirmation, exactly ten codes, sign-in on a new device with a
code alone (its wrap returned, nine left, the other device signed out, the
sign-in counts as a recent proof), a used code refused, new codes ending
the old ones, and the passkey still signing in. In Yab on localhost the real
`vault.ts`: ten distinct 26-character codes, a code typed in lower case
with spaces and "o" for "0" reads back, its proof matches only its own,
and its wrap opens the vault only for its own account (simulated, no
authenticator).

**Open.** Passkey sign-up in Safari and Chromium on localhost and on a
phone on staging; a recovery sign-in that opens board accounts.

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

## Go backend consolidation

On 2026-12-05 the Laravel Go module moved to `server/` and became the only
backend in the working tree. The PHP server, legacy Vite proxies, and PHP-only
test pages were removed. The Go environment file moved with the module and
stays ignored. The same Postgres database and application key are used, so
the directory move requires no data migration or key change.

## Development database

On 2026-12-06 local development moved to a Neon `dev` branch created from
`main`, so it started with the existing accounts and data. `main` is reserved
for production; Render applies migrations there on startup. The local
`server/.env` sets `APP_ENV=local`, which lets `migrate` run without `--force`
and turns off the trusted-host check. The pending `create_profile_boards`
migration was applied to `dev`. The `neondb_owner` password was rotated after
it appeared in a session transcript. There is no separate test database yet:
the Postgres integration tests run in CI and skip locally without
`TANAKA_TEST_DATABASE_URL`.

## Docker and Render deployment

The Docker image packages the Vue build and Go binary on one HTTP origin.
GitHub Actions verifies changes to `neoslop` with an isolated Postgres instance
and a container smoke test. Render follows the branch after CI passes. The
Free service runs migrations in the runtime entrypoint before accepting traffic.
The same image can run behind an HTTPS reverse proxy on a VPS. The first
hosted deploy, public board requests, and custom domain remain deployment checks.
See [Deployment](deployment.md).

## Post details card in grids

On 2026-12-06 grids gained Danbooru-style post details: a glass card beside
the tile the mouse rests on or the keyboard focuses (`components/postPeek.vue`,
timing in `modules/postPeek.ts`). It reads only the post data the grid already
holds (tags by category, score, size, file type, age, source, uploader,
parent and children), so it makes no request. The card opens 520 ms after the
pointer or focus arrives, so a sweep across the grid shows nothing. While one
is open, or within 450 ms of it closing, the next tile's card follows after
110 ms and the card glides over instead of reopening. It closes 130 ms after
leaving, at once on a press, Enter, Space, Escape or window blur, and when the
column count changes. A scroll closes a pointer card and the next one waits
for the pointer to move; a keyboard card stays and follows its tile, because
arrow keys scroll the grid. Touch opens it only by a long press (below). The card takes no pointer
events and is `aria-hidden`: the tile's own description already reads the
rating, size and first names. Placement tries below, above, right and left of
the lifted picture inside the area under the desktop header. Preferences hold
an On/Off switch (`tanaka-post-peek`, on by default).

Verified in Yab at 1280 px with a mouse and the keyboard: the card opened
532 ms after an arrow key, switched between neighbours without closing,
followed a focused tile through a scroll, closed on Escape and on a mouse
scroll, and stayed off with the switch off. Not checked yet: reduced motion,
Safari's backdrop under the scale spring, and a physical pen or iPad pointer.

**Changed (2026-12-07): long press on touch.** A long press on a tile used to
start the system's link preview (iOS) or link menu (Android) and could lift
the tile for drag and drop. Now, after 420 ms of a still finger (10 px slop),
the grid opens the tile's card at once (`show()` in `modules/postPeek.ts`,
source `touch`) and clears its blurred preview (`revealed` on `Post`). Sliding
the finger moves both to the tile under it, with the page held still
(`touchmove` prevented while holding). Lifting closes the card, blurs the
tile again and swallows the click that follows for 600 ms, so nothing opens.
A second finger ends the hold and becomes the column pinch. Touch cards place
above the tile first, since the hand covers what lies below. Tiles carry
`-webkit-touch-callout: none` and `user-select: none`, and under
`any-pointer: coarse` `-webkit-user-drag: none`; `contextmenu` and `dragstart`
are cancelled only while a hold is pending or active, so a mouse keeps its
menu and link drag. The hover reveal of blurred tiles in `post.vue` now sits
under `(hover: hover)`: iOS keeps `:hover` on the last tapped tile, which
would have left it revealed after the hold. With the card switched off the
hold still reveals the picture. **Verified:** typecheck and build only.
**Open:** all of it on a physical iPhone and an Android phone, in particular
that iOS no longer lifts the link and that the held page does not scroll.

**Changed (2026-12-10): post links outside the grids.** The same card now
opens on post links elsewhere: "post #123" and `!post` example tiles in
`dtext.vue` (wiki pages, the artist's commentary, comments, the status reason),
the related posts diagram (not the current post's own node) and the pin
thumbnails. A directive, `v-post-peek` (`modules/postPeekLink.ts`), reports the
pointer, keyboard focus (`:focus-visible` only, so a click does not open it) and
a long press (420 ms, 10 px slop; lifting closes the card and swallows the
click for 600 ms; `-webkit-touch-callout: none` on the link, the context menu
cancelled only while a hold is pending) to one card for all of them
(`components/loosePostPeek.vue`, mounted in `App.vue`, closed on any route
change). Grids keep their own card. A link that only knows the number reads
the post with `board.post` 150 ms after the pointer arrives (or at the open
delay if that is shorter), once per session (200 kept), and the card opens
when it is here; a failed read shows no card and is tried again next time.
`usePostPeek` takes such requests (`PeekRequest` with `load`); a grid tile
still opens its card in the same step. The board name shows on the card only
for pins from "All boards". The card is now a `popover="manual"` shown as it
enters, so it sits in the top layer: a card for a link inside the wiki card (a
modal dialog) shows above it instead of under its backdrop; the popover's own
inset, margin, border and height are reset. **Verified:** typecheck and build.
**Not checked:** all of it in a browser, the grid card after the popover change,
the long press on a phone, a card over the wiki card.

**Fixed (2026-12-10): card stuck in the top left corner.** Observed by the user,
in grids before this change too and most often after clicking through: the card
sat at the top left of the area under the header and stayed until the next
press. Cause: the page replaced the tile or link under a still pointer (a new
post drawn, the grid drawn again). A removed element sends no `pointerleave` or
`blur`, so nothing closed the card, and placing it against the removed element
measured an empty box at 0,0, which the placement clamps to the corner (12, 84).
Now `usePostPeek` does not open a card whose anchor is no longer in the page,
and while a card is open it checks each animation frame that the anchor is
still connected and dismisses it when not; `postPeek.vue` never places against a
detached anchor. **Verified in Yab** on the gallery at desktop width with
dispatched pointer events: removing the hovered tile 200 ms in (before the card)
gave 12,84 before the fix and no card after; removing it with the card open left
it at 12,84 before and closed it after; a plain hover still opens the card
beside the tile. Not checked on the real click-through paths or on a phone.

## Tag tools and the wiki card

On 2026-12-06 each tag on the post page gained three controls: `?` opens the
tag's wiki, `+` adds the tag to the search and `−` excludes it. Post links
carry the gallery's query (board, tags, filters), so `+` and `−` edit the
search the post was opened from and keep its board and filters; a post opened
on its own starts a new search on its board. Each control toggles: when the
search already has the tag, or its exclusion, the control is tinted and a
click removes it (`toggleSearchTerm` in `modules/searchQuery.ts`, links in
`modules/tagSearchLinks.ts`). They are router links, so a middle click opens
the search in a new tab.

**Changed (2026-12-08).** On artist tags the `?` is an info button (the
`info` glyph in `components/tagGlyph.vue`, labelled "Artist info"). It opens
the same card, which already shows the artist entry, so only the label and
glyph changed. `displayTag` keeps underscores in tags that are one character, an
underscore and one character, such as `+_+`, `@_@`, `o_o` and `6_9`, since
those are faces; it still shows spaces for every other tag. **Not yet checked** in a browser or on a phone.

The wiki is a card, not a route (`components/tagWiki.vue`). A card keeps the
post, its zoom and the gallery return path in place, and wiki pages are
short. It is a modal `<dialog>` in both layouts. Above 1024 px it floats left
of the tag column, level with the `?` that opened it, as tall as the window
under the header allows, and springs out of the `?` with the post details
card's motion and sheen (`translate` 28 px + `scale` 0.6 → 1, spring 170/20);
it leaves back toward the `?`. At 1024 px and below it is a sheet from the
bottom edge. Links to other wiki pages open inside the card: the old page
slides out, the new one slides in from the side it was reached from, and the
card's `top` and `height` animate to the new size (`settle`). Sizes come from
layout, never `getBoundingClientRect()`: while the enter spring still scaled
the card, a measured box was too small and the card snapped at the end of
the motion. Moving it with `translate` also overrode the enter motion's own
`translate`. A ResizeObserver on the page settles the card after any change
(loading, examples, an opened `[expand]`), and a resize that starts mid-way
continues from the frame drawn. A new resize animation is held on its first
frame and plays from the next one, since Chrome starts it from the frame's
timestamp, which lags after rendering a long page, and it opened about 9 %
in. The card is placed only after Vue has drawn its content; placed before,
its height read 0 and it ran past the window's bottom edge. Back reverses the
direction. A modifier click opens a wiki link on the board. Search and post
links in the text leave the post, and the card closes on any route change.
`closedby="any"` gives light dismiss, with a backdrop-click fallback for
Safari; Esc and light dismiss go through `cancel`, which plays the exit.
Shortcuts pause while it is open, and the post page ignores Escape from
inside a dialog.

Danbooru's `!post #id` examples render as post tiles (`components/post.vue`,
so they blur by the same rating preference as the grid): a list of them
becomes a small gallery of square crops with captions, a single one sits
inline. Their posts come in one `id:a,b,c` search before the page shows, at
most 30; posts the board does not return stay as plain post links.
`!asset #id` embeds a Danbooru media asset, a file uploaded without a post
(on tag wikis usually a logo or official character art). Assets come in one
`/media_assets.json?search[id]=a,b` request (allowed by the relay), show as
tiles that open the asset on the board in a new tab, and are not blurred,
since they carry no rating. Every run of list items that open with an
example becomes a gallery, so a list mixing examples and text (or a
`!post`/`!asset` mix, as on `asuna_(blue_archive)`) no longer falls back to
pictures with the caption beside them; checked in Yab against `halo`. The tag
row has the wiki glyph before the name and add/exclude after it
(`components/tagGlyph.vue`, inline SVG in the gallery icons' stroke style
with the page icons' duotone fill).

Wiki pages carry no tag category, so a page reached from a link learns it
from the board's tag list, in parallel with the page: Danbooru
`/tags.json?search[name]` (`category`, the numbering Tanaka uses) and Moebooru
`/tag.json?name` (`type`; only 0, 1, 3 and 4 match, since its 5 and 6 are
circles and faults). The answer goes into the shared category map, so the
title colours when it arrives and the tag keeps its colour elsewhere. The
relay allows both paths. Checked in Yab: asuna (blue archive) → Blue Archive
→ Kivotos coloured as character, copyright and general. Wiki links in the
text take their tag's colour too, as on Danbooru: one
`/tags.json?search[name_comma]` request (in batches of up to 100 names and
1200 characters) covers a page's links, started with the page and not
awaited; links without a known category keep the link colour. Moebooru has no
batch lookup, so its links stay in the link colour. Title and links fade to
the new colour over 450 ms. Checked on `halo`: 54 general links and 1
copyright link coloured; there the answer came before the page, so nothing
had to fade.

Moebooru tag suggestions use `/tag.json?name=…&order=count&limit=12`
through the same direct read and signed-in relay fallback as other board
reads. The adapter converts spaces to underscores and lists circles and
faults under General in the suggestion menu. All boards still prefers
Danbooru2 for suggestions when available. A simulated response verified the
relay URL, query parameters, and conversion to suggestions. Live board and
physical-device verification remain open.

Artist tags often have no wiki page, so for an artist the card also reads
the board's artist entry, in parallel with the page: Danbooru
`/artists.json?search[name]` (other names, group, banned, links with an
active flag) and Moebooru `/artist.json?name` (links only). A page reached by
a link learns its category first, the same request that colours its title.
The card shows the other names merged with the wiki's, the group, a note for
a banned artist, the active links as rows of site and profile
(`modules/artistLinks.ts`: known sites by host, `@name` or `#id` for the
profile, twitter.com and x.com copies merged) and older links folded under
"Old links"; the wiki text follows when there is one. "View on" opens the
artist page. The relay allows both paths. Checked in Yab on limeindatrap
(no wiki page): other names, six links and the Danbooru artist link.

Boards read the page by exact title: Danbooru `/wiki_pages.json?search[title]`,
Moebooru `/wiki.json?query` filtered to the exact title. The board relay
allows both paths (`allowedBoardPath`). Pages are cached for the session.
`modules/dtext.ts` reads the DText subset tag wikis use (paragraphs, `h1.`–`h6.`
with or without `#id`, `*` lists, `[[title|label]]` with the `[[title (qualifier)|]]`
shorthand, `{{tags}}`, `"label":url`, `"label":[url]`, `[label](url)`, `[url](label)`,
`<a href>`, `[url=…]`, Moebooru's `<<url|label>>`, bare URLs, `ttp://` read as
`http://`, `post #id`, `!post #id`, `asset #id`, `!asset #id`, `@name` and `<@name>`
(Danbooru only), `thing #id` links for pools, artists, forum, comments and so on
(Danbooru's paths or Moebooru's `/pool/show/` ones, per the board's family, plus
pixiv/twitter/… as outside links; types a board has no page for stay text), `[ta:1]`
`[ti:1]` `[bur:1]`, `[b] [i] [u] [s] [tn]`, `[spoiler]` and `[spoiler=label]`,
`[quote]`, `[expand]`, `[expand=title]`, `[code]` and fences, `[hr]`, `[table]`, and
the HTML spellings `<b> <i> <strong> <em> <br> <quote> <blockquote> <hr> <table>…`).
`prepare` moves block tags (`[quote]`, `[expand]`, `[hr]`, code, fences) onto lines of
their own wherever they stand, so `a [quote]b[/quote] c` and
`[quote]text[/quote]` on one line become blocks, as on Danbooru; code, fences and
`[nodtext]` are matched first so their contents stay as typed. Tables become a
`table` block (`thead`, `tbody`, `th`, `td`, `colspan`, `rowspan`) rendered in a
horizontally scrolling box; `!post #id: caption` on its own line is a `figure`.
Same-page jumps (`"label":#anchor`, `[[#anchor|label]]`) are dropped to their label, and a
table of contents made only of them (as on `list_of_idolmaster_shiny_colors_characters`)
disappears. Not read: `:emoji:`, `[[Title#Section]]` section jumps (the anchor is dropped), topic
and pixiv page suffixes (`topic #1/p2`). The tree is rendered by `components/dtext.vue`
as Vue nodes. Board text never goes through `v-html`, and only http(s) and
board-relative links become links.

Checked: typecheck, build, and the parser on hand-written inputs for each of the
above (Node, no browser). Not yet seen: the table, figure, hr and labelled spoiler
rendering in the wiki card, or the parser on live pages.

Verified: typecheck, build, Go tests, and the parser on the live Danbooru
`hatsune_miku` and yande.re `bottle_miku` bodies. The first version's 404 from the relay
came from a dev server started before the allowlist change; `./dev stop` and
`./dev start` rebuild it. Measured in Yab at 1280 × 800 by frame
(simulated, Chrome): opening, following a wiki link and going back for three
tags moved at most about 56 px per 8 ms frame with no single-frame jumps, the
settled card kept its bottom at 788 px, and the action buttons were all
36 px (`.button` is content-box, so the padded "View on" link was 47 px
before the action bar switched to border-box). The enter spring overshoots
the bottom edge by up to 20 px for a moment. Controls in `base.css`
(`.button`, `.tile-action`, `.trigger`, `.chip`, segmented items) are now
border-box, so a size token is the whole height: measured on the post page,
gallery, preferences and albums, every control is 44, 36 or 30 px and tiles
75 px (before, text buttons were taller than icon buttons by their padding,
for example 62 px for a --size-l button). The backdrop fades in over 420 ms
and out in 180 ms with the card (WAAPI on `::backdrop`), at 42 % on desktop
and 58 % under the sheet.

The sheen on this card and on the post details card stopped mid-card: at a
260 % background, positions 100 % and 0 % leave the band over the card, so it
vanished when the animation ended. It now runs from 120 % to -20 % (or the
reverse), wholly outside at both ends, fades at both ends, and always travels
away from its anchor; before, it ran toward the picture on post details cards
above or left of their tile. Not checked yet: the sheet on
phone widths, Safari's backdrop fallback and motion, and keyboard order
through the tag tools (three extra tab stops per tag).

## Touch: no page zoom, pull down to close

**Added (2026-12-07).** On touch screens the page no longer zooms, so pinches
and double taps reach the app's own gestures (grid column pinch, post zoom).
The viewport meta carries `maximum-scale=1, user-scalable=no`, which Android
and installed PWAs honour; iOS Safari ignores it in the browser and on the
Home Screen, so `modules/pageZoom.ts` cancels `gesturestart` and two-finger
`touchmove` on the document when `navigator.maxTouchPoints` is non-zero. The
app's handlers listen directly and do not check `defaultPrevented`, so they
still run. `touch-action: manipulation` on `html` removes double-tap zoom;
elements with `pan-y` or `none` keep theirs. Desktop browsers keep page zoom.
`maximum-scale=1` also stops iOS zooming into focused inputs.

On the post page a one-finger drag down on the unzoomed picture pulls it after
the finger (60 % of the sideways travel), shrinks it toward 60 % about its
centre over 55 % of the window height and dims the stage and its glow toward
the page. Letting go past 110 px, or flung faster than 0.5 px/ms past 30 px,
calls `returnToGallery`; the picture stays where it was let go, so the view
transition morphs it from there into its tile. Shorter, it springs back over
320 ms (`translate`/`scale` transitions, separate from the zoom `transform`).
The pull starts only when the page cannot scroll up (`scrollY` 0 on the phone
layout, or on the sticky desktop stage), not from buttons, links or video,
and a second finger cancels it into a pinch. The direction is decided after
6 px; until then a downward start is already prevented, so iOS does not
begin its overscroll bounce. A swipe up still scrolls to the information, and
the swipe right back is unchanged. **Verified:** typecheck and build only.
**Open:** physical iPhone (Safari and Home Screen) and Android: that pinching
outside the post zoom and the grid no longer zooms the page, the feel of the
pull, and the morph back into the tile from a pulled picture.


## Post states and removed posts

**Added (2026-12-09).** Tiles used to say "Preview unavailable" for every
post without a picture. The boards differ, so zen-bridge 2.1 reads a
`Post.state` (`active`, `pending`, `flagged`, `deleted`, `banned`, `hidden`).
**Danbooru:** a deleted post keeps its picture, so its tile shows it at half
opacity with a "Deleted" badge. A banned post (a takedown, or an artist ban
that `autoban` applies) loses `file_url`, `large_file_url`, `preview_file_url`
and `md5` for anyone below approver but keeps the rest of its JSON, also for
guests. It reads "Removed". A post with no media URLs that is neither banned
nor deleted (a level or safe-mode block) reads "Hidden". The deletion reason
is not on the post: `board.statusDetail(post)` reads the newest row of
`/post_flags.json?search[category]=deleted&search[post_id]=ID`, whose own
`category` says `rejected` for it, so only `reason` and `created_at` count.
`/post_flags/ID.json` returns not found. The relay allows `/post_flags.json`.
**Moebooru:** Konachan and its kin hide deleted posts from guests entirely,
and the owner's signed-in `status:deleted` search also returned `[]`, so a
deleted post is just not found there and no reason is available.
`flag_detail.reason` is mapped in case another Moebooru board serves it.
**Albums** keep Danbooru's batch lookup with `status:any`, so deleted posts
stay. A post the board no longer returns (a 404, `BoardNotFoundError` from
Moebooru, or one missing from a Danbooru batch) now reads "no longer
available on its board" instead of "could not be loaded", and offers no retry.
**Verified:** typecheck, build, `go test`, and zen-bridge's
own tests with fixtures. **Not verified:** live Danbooru responses (the sandbox's
requests were challenged by Cloudflare); check a deleted post, a banned post and
`post_flags` in the browser. **Open:** the tile placeholders on a phone, a
placeholder tile for removed album items so they can still be taken out of the
album, and the info-column card.

**Added (2026-12-10): tag backdrop on picture-less tiles.** A tile with no
picture now shows the post's own tags as fourteen faded rows behind its label
(`post.vue`, `.tag-ghost`). The text is bold and sized from the tile's height
(`.unavailable` is a size container): fourteen rows at a 1.25 line height fill
the tile top to bottom, and the spacing keeps descenders clear of the line
above. A tall or narrow tile is cut off at the sides and faded top and bottom.
Artist, copyright and character tags keep their
category colour, general tags stay neutral. Each row starts past the left
edge and runs past the right, so the frame clips both ends, and the rows
The label sits on a glass pill only when
tags are present. The tags come from the post JSON already loaded, so the
backdrop adds no requests. Rows are seeded by post id, so a tile keeps its
pattern. Banned posts keep their tags in the JSON, so a removed tile shows
them too. **Verified:** typecheck and build pass. **Not verified:** the look
on a phone, in the browser, or on a physical iPhone. **Open:** the tumbled-tag
treatment for failed tiles, and the viewer's "media unavailable" surface,
which is still a plain black surface.

## Post information block

The Information section on the post page is two lines. The first holds the board
icon, the board name and `#id` (a link to the post on the board) and the post's
age in words, with the exact time in a tooltip (`modules/age.ts`, shared with the
peek card). The second holds a glass pill button (score, rating glyph, chevron) and the
source domain, which sits at the right and loses the start of its domain first
(`direction: rtl` on the text with a `<bdi>` inside); the pill never shrinks. The
pill toggles a card that grows below the line (a `grid-template-rows` 0fr to 1fr
transition on the app's glide timing, `inert` while closed; the padding sits inside the clip so it grows with the card, the rows fade and rise a beat after the space opens and fade out first, and the clip is `contain: layout`) with the rating spelled out and the up and down
votes, so the source link stays visible; growing the pill itself would have
covered it. Icons that must follow the text colour (score, source) are painted
as CSS masks of the SVGs; a mask URL passed through a Vue `:style` custom
property was dropped, so the URLs live in the scoped CSS. This replaced a
wrapping flex row in which a long source domain dropped below the board block.

The glass pill keeps the lighter blue fill it had before (`--_fill` overridden on
the glass control).

A deleted, removed or hidden post gets a status card below the first line, in
`#E96571` at 20%. Its header reads like "Deleted 3 years ago" (the time of the
flag follows the title, so nothing sits on the opposite side), and the reason
renders through `dtext.vue`, so "post #123" in it becomes a link to the
replacement. The reason comes from `post.statusDetail` or, for deleted and banned
posts, `board.statusDetail(post)` (the Danbooru flag lookup), which the page
fetches after the post loads and discards if the post changed meanwhile. Without
a reason the card says the board gave none. Hidden posts get a card without a
fetch. Konachan deleted posts never reach the page.

Rating tints are shared tokens in `styles/color.css` (`--rating-safe`,
`--rating-sensitive`, `--rating-questionable`, `--rating-explicit`: aqua, terra,
lux, primary light). The post page, the peek card chip and the rating picker's
shown state use them; a blurred rating stays white with its dot pattern and an
excluded one stays faded, so the states still read apart.

The rating picker's expanded list opens the same way as the information card (a
`grid-template-rows` 0fr to 1fr clip on the app's glide timing, the gap above the
list inside the clip, a staggered fade, `inert` while closed) instead of toggling
`display`. Checked in Yab on the gallery page: it closes to 0px and the lit
selection glow is not clipped; not checked on a phone or with the keyboard.

The artist's commentary is the first text under the "Information" heading, only
when the board has some (`components/artistCommentary.vue`). Danbooru only:
`DanbooruBoard.artistCommentary(postId)` reads `/artist_commentaries.json` with
`search[post_id]`, and the Moebooru boards have no equivalent, so the section is
absent there. The server's board proxy allows that path for Danbooru, so a board
that is read through Tanaka shows it too. It shows the board's translation by
default and a round icon button (akar-icons "language", `assets/gallery/language.svg`,
an `aria-pressed` glass control) floats at the top right and shows the artist's own
words; it only appears when both exist, and a text with only one side shows that side.
The text is clamped to three lines
(`max-height: calc(3 * 1.55em)`) and, when it is longer, the third line fades with a
mask whose fade length is a registered `<length>` property, so it melts away as the
text opens. The reader's `.dtext` and `.dtext-runs` are grids, and a grid box takes a
whole column away from a float instead of wrapping around it, so inside the
commentary they are plain blocks (paragraph gaps return once it is open). A
transparent button over the clamped text opens it on any tap, so links inside wait
until it is open; "Show less" closes it. Opening and closing animate the height with
the Web Animations API on the facts card's timing (280ms, `--ease-out-soft`), holding
`max-height` and `overflow` by hand while it runs, and skipped under reduced motion.
Overflow is measured with a `ResizeObserver` only while collapsed and not animating.
The measuring and the glide live in `modules/clamp.ts` (`useClamp`), which the
comments use too; the clamp, the fade and the tap target stay in each component's CSS.
A text only one line longer than the clamp shows whole, with no fade and no tap,
since opening it would reveal a single line: the clamp applies only when the full
text (`scrollHeight`, the same with the clamp on or off) is taller than four
lines. Paragraph gaps follow the open state rather than the clamp, so turning
the clamp off cannot change the measurement and flip it back. Not checked in a
browser.
The switch is not inside the clipped text, because the clip (and the fade mask) cut
off the glow of its pressed state; it is absolutely placed at the top right of the
section, and an empty float of the same size inside the text makes the text wrap
around it. Loading: `modules/artistCommentary.ts` keeps one read per post for the
session, and the post page starts it in the same step as the post request, so on
most posts it has finished before the Information section is drawn and nothing
moves. A read that is still running when the section appears is drawn when it
arrives and the section grows in (height, margin and opacity, 280ms) so the column
slides down instead of jumping; a post without commentary changes nothing. A failed
read is not cached.
Checked against the live API shape (post
8000000, translated description); the wrapping and the animation are not checked in a
browser, at phone width, with the keyboard, or with a title-only or very long text.

Not built yet, by decision: pools (they belong to the
larger navigation revision together with navigating the current query).

Checked in Yab on a real Danbooru post, with a long source domain forced into the
DOM, with the card open, and the status card on a deleted Danbooru post
(7072966, reason "Unapproved in three days"). Not checked a taken-down post, the
replacement link, a hidden post, at phone width, on Safari, with
keyboard focus, or with a board that has no score, rating, votes or source.

## Post comments

**Added (2026-12-10).** The facts pill shows the akar-icons
"comment" bubble (`assets/gallery/comment.svg`, the same bubble as `language.svg`,
painted as a `.mark` mask in the text colour) and the count between the score and
the rating glyph. The count leaves out deleted comments and the fact is absent
at zero, while the read is running, and when it failed; the pill's accessible
label names it. There is no separate way to the comments: the pill opens the
facts card, and the comments are its last section (`components/postCommentList.vue`,
one comment in `commentItem.vue`).

**The card.** Comments are grouped into threads from their quotes
(`modules/commentThreads.ts`). A reply whose leading quote names `comment #ID` goes
under that comment. With only `NAME said:` it goes under NAME's latest earlier
comment whose text starts like the quote (first 60 characters, quotes and
whitespace ignored). The leading quote is removed from the reply's text. A quote
whose comment is not in the list stays as a "Quoting NAME" chip (`<details>`)
that opens to the quoted text; a second quote in the same reply stays in the
text as a normal quote block. Threads are one level deep: every reply sits under
the comment that began its thread, in time order, and one that answers another
reply shows "@NAME". Threads are ordered by their newest comment, so the latest
talk is at the bottom; pinned (sticky) threads come first. The card first shows
the newest threads up to about five comments (always at least one thread) and
"Show N earlier comments" above them opens the rest. A deleted comment shows as
"Deleted comment" only when it starts a thread with live replies; other deleted
comments are left out. A comment at or below score -8 (Danbooru's default
threshold) folds to "Hidden for its low score. Show it". Each comment shows the
author, coloured by Danbooru's user level, which comes in the same request
(Gold in the meta colour, Platinum muted, Builder, Contributor and Approver in the
copyright colour, Moderator in the character colour, Admin and Owner in the
artist colour, Member white), the score when it is not zero, and the age with
the exact time in a tooltip. The text goes through `dtext.vue`, so spoilers are
the wiki's white block, and it is clamped to three lines with the commentary's
fade and tap-to-open. Wiki links in comments, the artist's commentary and the
status reason open the wiki card, springing from the link, as a tag's "?"
does (the post page provides `openWikiKey`; `dtext.vue`'s `wiki` event now
carries the link element). Post links show the post details card (see "Post
details card in grids"). The "Quoting NAME" chip has a chevron that turns when
it is open and a lighter fill on hover and keyboard focus. `!asset` reaction images show as "asset #ID" links,
because their pictures would take another request.
Checked the thread builder on five live posts (four Danbooru posts with 6 to 26
comments, including a two-quote reply and reply chains, and Konachan post 1 with
`said:` replies); every reply was placed. Writing comments from Tanaka is the
next step: the reply button should write Danbooru's `said in comment #ID:` form
so threads stay intact on the board.

**Reads.** `board.comments(postId)` returns `PostComments` (`modules/safebooru.ts`),
oldest first. Danbooru: `/comments.json` with `group_by=comment`,
`search[post_id]`, `limit=1000` and `only=...,creator[name,level_string]`; the
flat `creator_name` that zen-bridge's parser expects is gone from the API, so
Tanaka reads the nested creator itself. A list of 1000 is marked `capped` and the
pill shows "1000+". Moebooru: `/comment.json?post_id=`, the whole list in one
response (no paging, newest first, re-sorted). Both paths are allowed in the
board proxy, so relayed boards count too. `modules/postComments.ts` keeps one
read per post for the session; the post page starts it beside the post request,
as with the artist's commentary, so the pill rarely changes width after it is
drawn. A failed read is not cached.

**What the data looks like** (1000 recent Danbooru comments, 2026-12-10): 20%
start with a quote, and 97% of those use the reply button's form
`[quote]NAME said in comment #ID:` so the parent is known by id; the rest use the
older `NAME said:` (Moebooru only has that form). Quotes were never nested,
since the reply button drops the quoted comment's own quote; 0.4% quote two
comments. Body length: median 60 characters, 90th percentile 284, longest 2215.
3% were deleted, and a guest gets those without a `body`. Konachan and yande.re
answer `comment.json` to guests.

Deleted Danbooru comments reach a guest without `body`, `creator` or `score`;
the reader leaves those empty.

**Writing (2026-12-10).** On Danbooru2 boards with a connected account the
comment section ends in a composer (`components/commentComposer.vue`), every
comment offers Reply, and the account's own comments offer Delete
(`commentItem.vue`). Writes go from the browser with the account key, like
favorites (`postComment` and `deleteComment` in `modules/boardAccounts.ts`):
`POST /comments.json` with `comment[post_id]` and `comment[body]`, and
`POST /comments/ID.json` with `_method=delete` (Danbooru keeps it as deleted).
Both are form posts with login/api_key in the query, so there is no preflight;
the vault unlock prompt comes up if it is locked. A reply shows "Replying to
NAME" as a chip and adds Danbooru's own reply quote on sending
(`replyQuote` in `modules/commentThreads.ts`:
`[quote]NAME said in comment #ID:` with the parent's text minus its own
quotes), so it threads here and on the board. Own comments are matched by the
creator's user id (now read with the list) against the account's `userId`.
The sent comment goes into the session cache at once (`addComment`,
`markCommentDeleted` in `modules/postComments.ts`, `commentsVersion` makes the
page read the list again), so the pill count and the card update without a
request, and it glows once. Delete asks in place ("Delete this comment?
Delete / Keep"). The draft is kept per post in sessionStorage; a failed send
keeps it and shows the reason under the field. Nothing is queued offline. A
Tanaka user on a Danbooru2 board without an account sees "Connect your account
to comment here"; guests see nothing. Moebooru writing, editing, comment votes
and "do not bump" are not built.
**Verified on Testbooru** in Yab with the dev app, account `tanaka`, on post
364: a new comment appeared at once with Reply and Delete and the count went
3 → 4; a reply showed the chip, threaded under it, and the board stored
`[quote]\r\ntanaka said in comment #72:\r\n\r\n…[/quote]\r\n\r\n…`, the
form its own reply button writes; Keep cancelled a delete; deleting the parent
left "Deleted comment" above the reply (count 4); deleting the reply removed
the thread (count 3); the board then listed both as deleted. Comments with
raw HTML, `javascript:` links and broken markup (someone's probes on Testbooru)
render as text. **Constraint:** Danbooru sends no CORS headers on a refused
write (an anonymous POST got 403 with none), so the browser sees a network
failure and Tanaka can only say the board rejected the request, not why.
**Not checked:** a refused write with a real reason (new-account limits), a
locked vault, phone width, keyboard-only use.

**Changed (2026-12-10): send button in the field.** The Comment button below
the field had its lit glow cut off by the facts card's clip. The composer now
sends with a round icon button inside the field at its bottom right (akar-icons
"send", `assets/gallery/send.svg`), tonal while the field is empty and the lit
primary once there is text, as in chat apps. The field keeps `field-sizing:
content` with a minimum height of the button plus its insets, so one line holds
the button centred. The shortcut shows as key caps (`keyCaps('mod+Enter')`, the
shared `kbd` style). The facts card's clip now reaches 0.75rem past the column on
each side with the content padded back in (`.facts-clip`), so glows at the edge
are not cut while the text stays aligned. **Checked in Yab** at 1276 px: the
button sits inside the field with its glow whole, and the page does not scroll
sideways. DText preview is still to come.

Then (same day) the send button became `.button-tiny`, a new size in
`styles/base.css`: `--size-s` (1.85rem) with a `::before` hit area that reaches
the 44px touch target (`::after` is the spotlight's). It sits 0.25rem
(`--send-inset`) inside the field's bottom right corner. One line is exactly the
button's height plus the inset on both sides (`min-height`, and `padding-block`
derived from it and the 1.5 line height), so text and button share a centre
line, and the field's radius is the button's radius plus the inset
(`calc(var(--size-s) / 2 + var(--send-inset))`), so the curves are concentric.
The field's end padding reserves the button's width; before, a later `padding`
shorthand cancelled it and long text could run under the button.
**Measured in Yab** at 1276 px: field 37.59px, button 29.59px, text, button and
field centres all at the same y, inset 4.00px right and bottom, field radius
18.8px = 14.8px + 4px; with three lines the button stays 4px inside the bottom
corner and the text ends 8px before it. The concentric rule is now in
`AGENTS.md`.

**Verified:** server `go test ./...` (proxy paths), client typecheck and build,
the Danbooru query shape against the live API, the pill on real posts (by the
user). **Not checked:** the card in a browser, a relayed board, a post with
1000+ comments, yande.re (its `comment.json` was empty for every post tried), at
phone width, with the keyboard.

## Related posts diagram

**Added (2026-12-10).** The post page's information column gets a "Related
posts" section below Information when the post has a parent or children
(`components/postRelations.vue`, nodes in `relationNode.vue`). `board.relations(post)`
(zen-bridge 2.1) asks for `parent:PARENT status:any` (the parent and the
siblings) and `parent:POST status:any` (the children) together, only when
there is something to ask about, once the section is within 400 px of the
screen. **Layout:** one relative in all is drawn on one line, parent left,
child right. Otherwise the parent is above the current post, the siblings
beside it and the children below. The parent is teal with a rhombus connector
and children are orange with circles. Only a direct relative carries a
connector, and its tile has the matching cutout (a `clip-path` polygon: a half-circle in
sixteen steps for a child, a half-rhombus for the parent). One width (`--line`, 3 px) serves the lines, the current post's frame, the gap
between frame and tile, and the cutout padding. The current post has a
frame in its role colour, a gradient when it is both. Tiles are square and
follow the rating blur; deleted, removed and hidden posts look as in the grid,
and a parent the board does not return is a dashed "Not available" tile.
**Scrolling:** only the siblings and the children scroll sideways. A row fades
at an edge by as much as it has scrolled away from it (up to 28 px, set as
`--fs` and `--fe` from the scroll position), and the fade is a mask that skips
the band above the tiles, so the line is never faded. The parent and the current post stay in the first column, so every
line keeps its origin on screen. The lines are CSS only: each tile draws the
stretch of line from the previous tile to itself and the drop into its own top,
so nothing is measured and the line scrolls with the tiles. The line
leaves the trunk with a corner that comes down from the parent (or from under
the current post, for the children) and turns right; only the last tile turns
a corner at the far end. Rows are not capped, so a family of hundreds
paints hundreds of tiles; the board returns at most 200 per list and
`complete: false` shows as "N+" in the summary. **Navigation:** a tile replaces
the history entry, so Back still returns to the gallery; the grid handoff is
not updated, so Back does not morph into a tile and the a/d keys report the
post is not in its list. `/dev/relations` (dev builds) draws every layout with
made-up posts. **Verified:** typecheck, build and the dev page in Yab at
1280 px, with the info column's 24 rem width and 21 rem. **Changed (2026-12-10):** a thin line crossed each child's circle on the real
post page in Yab. It sat where the scroller's two mask layers (the opaque line
band and the fading tiles) meet, which is the tile's top edge: on a fractional
pixel the seam is slightly transparent. The band now overlaps the fading layer
by 2 px. The cutout is a `clip-path` polygon rather than a gradient mask (it
was suspected first). The main line (parent to current, current to first
child) is above the side branch. Each trunk runs between the outer edge of the
current post's frame and the next post, and its gradient (parent colour to
child colour) finishes before the level where the side line turns, so solid
orange meets the scrolling line. **Open:** a 1 px step can show where the
static corner meets the scroller's line on fractional layouts; confirm the
line and cutout on the real page. Real
Danbooru and Konachan families, touch scrolling and the fade on a phone,
Safari's SVG mask, keyboard focus rings clipped at the scroller's edge, and
the status card.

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

## Preferences (2026-12-11)

**Preferences overview (2026-12-13).** Content and Privacy load separately.
Data & storage keeps the old `#offline` link and media store. The existing
offline modes still govern media copies only. Clearing images now asks for
confirmation. Adding a board uses a native dialog and the existing catalog
and detection flow. The first configured board remains the search default.
Sections marked Planned contain no working controls.

Mouse reveal defaults to Hover. Hold reuses the long-press duration,
temporarily reveals a blurred tile and consumes the click on release.
Touch reveal remains in Controls. Disabling the missing-image tag background
skips generation of its rows. The two device-local Recents choices gate
automatic activity writes for all accounts in this browser. They leave
previous history, explicit pins, browser history and media storage alone.

Tested the settings layouts at 1340 px and simulated touch at 390 and 320 px
in Chrome, plus mouse hold on fixture tiles. No signed-in board, vault or
activity writes, physical device or Safari checks.

**Controls (2026-12-12).** The live editor replaces the temporary prototype.
Desktop opens Keyboard and mobile opens Touch. Mouse & trackpad and Touch
load independently of the editor. The shared link format is
`#section/panel/setting`. For example, `#controls/mouse/wheel` selects
the panel, scrolls the row into view and focuses it after mount. Viewer
panels replace the fragment so Back from a linked row restores the panel.
The wheel and swipe options keep their existing storage keys but are now
edited in Controls and excluded from Reset viewer. Other interaction options
live in `tanaka-controls`. Hover and touch preview have separate choices.
A JS timer gates blur reveal even when motion settings suppress CSS delays.

Dynamic imports alone still fetched every section during worker installation.
The production worker now skips shortcutEditor JS and CSS at install and
caches them on first request per build. A cold direct link also asks the
first active worker to cache them. Other sections stay in the offline shell.
If the editor has never been opened online in this build it offers a reload
after reconnection. Check the asset naming rule if chunk names change.

Checked with Vite preview in Chrome at 1340 px and simulated touch at 375 px:
zero editor files cached at install, two after use, offline reload including
a direct first visit, offline first-use message and recovery, recording,
conflicts, sequence prefixes, alternate keys, removal, lookup and reset.
Also checked real dispatch after reload, modified tag polarity and post
navigation, disabling single keys, timeout, digit conflicts, viewer links and
reset. At 320 and 1025 px all three tabs fit. With local fixture posts in
Chrome, tested mouse click, simulated trackpad, mobile long press, double tap
and pull down to the original search. Build, typecheck and Go tests passed.
No physical phone, Safari native link menu or signed-in favorite write test.

The profile popout and mobile Home sheet now open Preferences for both guests
and members. A guest can open the desktop popout even when sync needs no
attention. Preferences no longer appears in the main route list. The vertical category list sits beside the content above 1024 px.
On smaller screens the bare route shows the list and each fragment opens
a detail with a Preferences link back. Gallery controls remain in the gallery.
Checked in Chrome at 1025 and 1360 px (mouse and Enter) and 320 px
(simulated touch), including the mobile search pill and return to gallery
with the query intact. No physical device check.

- Interface (desktop default, #interface, 2026-12-12) saves transparency,
  lighting, background grain, motion and contrast in tanaka-interface.
  System follows live media queries. Explicit choices override them in CSS
  and JS. Lighting off retains a fixed top inset on glass and primary
  controls without the pointer effect or glow. Stage grain and ambient
  light remain independent. Reduced skips spatial transitions and None
  also skips fades. Direct gestures remain available.
  Checked in Chrome at 1360 px and simulated touch at 320 and 390 px:
  emulated system changes, overrides, arrow keys, reload, search and
  gallery return with motion off. Verified static top edges on desktop
  after moving the pointer. Physical Safari and live gallery gestures
  remain untested.
- Post viewer (#viewer) pairs a clickable desktop schematic with
  Layout, Stage, Blocks, Actions, Information, Related and Tags controls.
  Reordering uses buttons so touch and keyboard have the same options.
  The preview uses the bundled avatar and makes no board requests. Reset
  requires confirmation and only affects the viewer.
- Controls (#controls) groups Keyboard, Mouse & trackpad and Touch.
- Boards (#boards) keeps board management, accounts and favorite sync.
- Offline (#offline) keeps the existing storage and sync controls.

Hiding Information previously hid the reason for a removed post as well.
When that block is hidden, the post page renders PostInfoStatus separately.

Verified in Chrome with a guest profile at 1220 px and simulated touch at
390 and 320 px. Checked the profile link, section switching, width by keyboard,
block visibility, action and tag order after reload, search via the mobile
pill and return from a direct post URL with the search query preserved
(board requests blocked). No physical phone, signed-in account or live
removed post check.

## Post viewer customization (plan)

**Status (2026-12-11): built and merged into `neoslop` (not pushed). The reference below is the current state; the steps after it are the log of how it came about.** The post page
(`pages/posts/[board]/[id].vue`, ~1600 lines) becomes a set of movable blocks
with one saved configuration. How it looks in settings is decided separately,
in the preferences overhaul. This entry fixes what the viewer supports.

### Reference: every setting (for the preferences overhaul)

All of it lives in one localStorage entry, `tanaka-post-viewer`, owned by
`modules/postViewer.ts`, which exports a writable `computed` for each setting
(assign to change it; the page reacts at once). The entry is
`{ version: 1, blocks, side, width, wheelZoom, options: {…} }`. A missing key
means its default, so nothing needs migrating when a setting is added; a list
(`blocks`, `actions`, `tagOrder`) is merged with the known items on every read
(unknown items dropped, new ones appended with their default), so a saved order
never hides something added later. `resetPostViewer()` preserves the two options owned by Controls.
Preferences → Post viewer edits these values directly.

| Setting (export) | Saved as | Values, default | What it does | Where |
|---|---|---|---|---|
| Column side (`infoSide`) | `side` | `right`, `left`, `below` | The information beside the stage, or under it for the most room. From 1025 px only; below that the phone layout stays. `below` has no stage padding or rounding and runs under the header. | Layout |
| Column width (`infoColumnWidth`) | `width` | rem, 18–40, 24 | Width of a side column; the grip between the columns drags it (arrow keys too, double click resets). Not used by `below`. | Layout |
| Wheel (`wheelZoom`) | `wheelZoom` | `auto`, `on`, `off` | The plain mouse wheel over the stage: `auto` zooms beside the stage and scrolls under it, `on` always zooms (the page cannot scroll from over the stage), `off` never zooms (a zoomed picture pans). Ctrl or Cmd with the wheel always zooms. | Controls → Mouse & trackpad |
| Blocks (`infoBlocks`) | `blocks` | `actions`, `navigation`, `information`, `relations`, `tags`, each `{ id, visible }`, in that order | Order and visibility of the column's blocks. `actions` holds the size line, the original-file link and the big buttons; `navigation` the steps through the list and the post's pools (an entry saved before it existed gets it last). The status card of a deleted, removed or hidden post is part of `information` and stays visible separately when that block is hidden. | Blocks |
| Actions (`actions`) | `options.actions` | `share`, `album`, `favorite` visible; `copy-image`, `copy-link` hidden; each `{ id, visible }` | Order and visibility of the big buttons (three columns, rows wrap). Only actions with no other place in the page are offered: the board, the source and the original file keep their links. | Actions |
| Facts (`factsMode`) | `options.factsMode` | `collapsed`, `always` | A pill that opens a card, or no pill and the card always open (source, score, rating, votes, comments). | Information |
| Commentary language (`commentaryOriginal`) | `options.commentaryOriginal` | off | The artist's own words first, not the board's translation. | Information |
| Commentary open (`commentaryOpen`) | `options.commentaryOpen` | off | A long commentary opens in full at once. | Information |
| Related posts (`relationsMode`) | `options.relationsMode` | `graph`, `compact` | The diagram, or two short rows as on Danbooru (parent and siblings; the post and its children). | Related |
| Tag order (`tagOrder`) | `options.tagOrder` | category keys, default `artist, copyright, character, general, meta` | Order the tag groups are drawn in. | Tags |
| Tag buttons (`tagSearchTools`) | `options.tagTools` | on | The add-to-search and exclude buttons beside each tag (the wiki button stays). | Tags |
| Zoom dial (`zoomDial`) | `options.zoomDial` | on | Off stops drawing the dial and its readout; zooming itself is unchanged. | Stage |
| Original first (`originalFirst`) | `options.originalFirst` | off | The original file is shown at once and the sample is not fetched; falls back to the sample if the original cannot be drawn. | Stage |
| Stage glow (`stageGlow`) | `options.stageGlow` | on | Off leaves out the glow and the grain behind the picture. | Stage |
| Swipe to step (`swipeNavigation`) | `options.swipeNavigation` | on | A horizontal swipe on the zoomed-out picture steps to the next (left) or previous (right) post of the list. Off keeps only the old swipe right = back. | Controls → Touch |

**Things a settings page has to respect.**
- Hiding the `actions` block or the `favorite` action also removes the target of
  the `f`, `shift+f`, album and `1`–`9` shortcuts; they then do nothing. On a
  phone the floating star stays regardless.
- The glow is still computed with `stageGlow` off: `copyImage` uses it to learn
  whether the board sends CORS headers. Do not make it conditional.
- `side` and `width` only matter from 1025 px; offer them as desktop settings.
- `wheelZoom: 'on'` in `below` leaves no way to scroll with the wheel over the
  stage; say so next to the choice.
- Keep the status card out of any hide control (it says why a post is gone).
- Group the settings as the "Where" column says; those names are the ones the
  agreed scope used.

**Not built, by decision or for later.** Grouping the general tags by taxonomy
(the taxonomy is on the experimental branch). Moving the stage itself. Settings
per board. Syncing the settings with the Tanaka account (the entry is plain
JSON, so it can be sent as it is).

**Configuration.** One serializable object, `{ version, layout, width, blocks,
options }`, kept in `useLocalStorage` like `modules/preferences.ts`. Plain JSON,
so it can later sync with the Tanaka account on `/tanaka-api`. On load it is
merged with the block registry: unknown blocks are dropped, new blocks are
appended, so a saved order never hides a block added later.

**Layout.**
- Info column on the left or right (desktop).
- Column width changed by a drag handle on its edge (today fixed at 24 rem).
- A third layout: info below the stage as on mobile, to give the image the most
  room. The stage then loses its padding and rounding. Open problem: the page
  no longer has a way down with the wheel, because the wheel zooms the image.
  Decided (2026-12-11): in this layout the wheel scrolls and Ctrl/Cmd+wheel
  zooms. Zooming with the plain wheel is also an option, since in the side
  column layouts the column does not scroll with the page; the option applies
  to all layouts.
- Below 1025 px the info is already under the stage; block order and
  visibility apply there too, side and width do not.

**Blocks** (order and visibility chosen by the user):
1. **Tools + actions**, one block. Individual actions (the big buttons) can be
   hidden and reordered, like an iOS share sheet. The compact favorite dock on
   mobile is separate and must survive hiding the block.
2. **Information**: artist commentary, origin, facts. Facts is either
   collapsed (pill, today's behavior) or always visible: no pill, the card's
   content (rating, votes, comments) sits under the board and source domain.
   Commentary: default translated or original, and optionally open by default.
   The status card (deleted, hidden, taken-down post) is pinned and cannot be
   hidden.
3. **Relationships**: the diagram (default) or the compact danbooru.style form,
   one or two lines (parent, children).
4. **Tags**: order of categories, and the +/- tag tools can be turned off.

**Other viewer settings to be ready for:** hide the zoom dial; load the
original at once instead of the sample; turn off the ambient glow behind the
image.

**Constraints found in the code.**
- `copyImage` uses `ambient` as the probe for the board's CORS headers (no
  glow means the link is copied instead). Turning the glow off must keep the
  probe, or copying an image breaks.
- `data-spotlight` on the actions, `focusInfo` and the `detail-more` pill
  depend on where the blocks are. Check them for every order.
- Comments live inside the facts card; they are not a separate block.

**Possible upgrade, not planned now.** Group general tags by taxonomy. The
taxonomy exists only on the experimental branch; revisit when it lands.

**Step 1: blocks (2026-12-11).** `[id].vue` (1600 → ~1190 lines) draws the
information column from `modules/postViewer.ts` (`visibleInfoBlocks`: ids
`actions`, `information`, `relations`, `tags`, saved as `tanaka-post-viewer`
in localStorage, merged with the known blocks on read). The parts are
`postInfoTools`, `postInfoActions` (exposes the album and favorite controls and
the dock for the page's shortcuts), `postInfoOrigin`, `postInfoStatus`,
`postInfoFacts` (owns the comments read and the open state) and `postInfoTags`
(emits `wiki`), each with its own scoped CSS moved unchanged. Headings stay in
the page, so a block moves together with its heading. No user interface and no
change in what is drawn at the default order. **Verified:** typecheck and
build. **Not checked in a browser:** that the column looks and behaves as
before (facts card open/close, comment glows at the clip edge, favorite dock
on a phone, tag tools, status card on a deleted post).

**Step 1 follow-up (2026-12-11).** The tag names lost their category colour
after the split: the global `.tag-artist` colour reaches the link only through
`a { color: inherit }`, which had lived in the page's scoped CSS; the tags and
the actions now carry it. The favorite button no longer moves between the
actions and a floating spot: the actions' star is always in the row, and on a
phone the floating one (`postFavoriteFloat`, its own `ProfileFavorite`) leaves
with the info button as soon as the page scrolls off the stage (same
`dock-action` transition, also hidden while zoomed). `ProfileFavorite` follows
`isFavorite` from the account mirror, so the two stars agree. The `f` and
`shift+f` shortcuts act on the actions' star, so they do nothing when that
block is hidden. Spacing between blocks is the column's `gap` (1.75rem); each
block is an `.info-block` and a block with nothing to show (empty relations, no
tags) is not drawn, so it leaves no gap. Not checked in a browser.

**Step 2: layout and wheel (2026-12-11).** `modules/postViewer.ts` also keeps
`side` (`right` default, `left`, `below`), `width` (rem, 18–40, default 24) and
`wheelZoom` (`auto`, `on`, `off`) in the same `tanaka-post-viewer` entry
(`mergeDefaults`, so an entry saved earlier keeps working). From 1025 px the
page's grid follows `layout-left|right|below` and `--info-width`; below that the
phone layout stays whatever the setting says. `below` drops the grid, the stage
padding and its rounding, makes the stage non-sticky and fills the window under
the header, and puts the information in a centred 44 rem column. The grip
(`postColumnHandle.vue`, absolute in the gap, hidden on touch and below
1025 px) drags the width, steps it with the arrow keys (Shift = 4 rem, the arrow
points the way the column grows) and resets it with a double click or Enter.
Wheel: Ctrl or Cmd with the wheel zooms in every layout. The plain mouse wheel
follows `wheelZoom`: `auto` is the old behavior beside the stage and `off`
under it (the page scrolls; a zoomed image pans), `on` zooms always, so the page
cannot scroll from over the stage. No user interface yet; try it with
`localStorage['tanaka-post-viewer']` (`side`, `width`, `wheelZoom`) and a
reload. Not checked in a browser: the grid and the grip, `below` under the
header, whether the zoomed image follows a column resize, and Cmd+wheel.

**Step 2 follow-up (2026-12-11).** The grip is a sticky grid item over the gap
(90% of the window under the header tall, centred in it, its own row and column
placed by hand next to the stage and the information), so it stays in reach
beside a long column. The stage under `below` is pulled up by the header's
height (cancelling the page's top padding), with the same height as padding
inside, so the black and the glow run under the header while the picture keeps
to the part below it. The earlier gap above the stage, and the stage covering
the top of the information, came from the desktop rule `top: var(--header-height)`
(for the sticky stage) shifting the relatively placed stage down; `below` sets
`top: 0`. **Checked in Yab** (LAN dev server, 2324×1424 window, a Danbooru post):
`below` puts the stage at 0–1424 with the picture centred below the header and
the information starting at 1424; `right` and `left` put the grip in the gap
(x 1906–1926 and 494–514), 570 px tall, and it stays at the same place at scroll
800; a synthetic drag, ArrowRight and a double click changed the width as
meant (30 → 20 → 21 → 24). Not checked: a real mouse drag, a phone, Safari.

**Step 3: facts mode (2026-12-11).** `options.factsMode` in `tanaka-post-viewer`
(`collapsed` default, `always`; `factsMode` in `modules/postViewer.ts`). `always`
draws no pill: the source is the card's first row (label "Source" on the
left, the link on the right, absent without a source), and the card is open from the start with no height or fade
animation and no `inert`; it gains a Score row, since the pill that showed the
score is gone. The comments stay the card's last section, as before.
**Checked in Yab** (a deleted Danbooru post and a live one): both modes, the
open card at 99 px, no pill, rows Score, Rating, Votes. **Not checked:** a post
with comments in `always` (neither post had any for a guest), a phone, the
comment composer's glow at the card edge.

**Step 4: commentary (2026-12-11).** `options.commentaryOriginal` (the artist's
own words first, default off) and `options.commentaryOpen` (a long text opens in
full at once, default off) in `tanaka-post-viewer`, read by
`artistCommentary.vue` from `modules/postViewer.ts`. Opening by default goes
through `useClamp`'s `reset(open)`: the text is measured closed, and the first
measurement that finds it overflowing opens it with no glide (a text that fits
stays as it is, with no "Show less"); the measurement may come after the box is
drawn, so the decision waits for it. The language switch still works, and
switching language opens the new text again when `commentaryOpen` is on. The
status card cannot be hidden. **Checked in Yab** on Danbooru post 12740104
(translated and original, long): default collapsed in the translation; open
shows the translation at 459 px with "Show less"; original and open shows the
original at 348 px; the switch back gave the translation, open. **Not
checked:** a text with only one of the two, a phone, keyboard, reduced motion.

**Step 5: compact relations (2026-12-11).** `options.relationsMode`
(`graph` default, `compact`) in `tanaka-post-viewer`; `postRelations.vue` takes
`mode` and keeps one loader for both. Compact is the Danbooru shape in Tanaka's
colours: row 1 is the parent, then the siblings and the current post in id
order (only when there is a parent); row 2 is the current post, then its
children (only when it has any). Tiles are 4.5 rem. With no lines to carry the
role, every tile has a 2 px outline in it: teal for a parent, orange for a
child, a teal-orange gradient for a post that is both (a parent that has a
parent, a sibling or child that has children, the current post by its own
role); concentric with the tile (radius + outline). The current post keeps the
graph's frame (3 px, 3 px gap, same colours) on a lighter plate, and its
tile takes a 2 px margin so a row's tiles line up. Rows are `relationRow.vue`:
sideways scroll, the diagram's edge fade, and the current post is scrolled
into view when the row's content changes. The summary line stays above. While
the board is still being asked, a known parent shows as a pending tile and a
known child as one pending tile. `/dev/relations` has a button (and
`?mode=compact`) to draw every case in either mode.
**Checked in Yab:** the dev matrix at 24 and 21 rem (parent with children,
child with siblings, both, a one-relative family, a large family, states and
blurred ratings) and a real Danbooru post (a child with one sibling) with the
option on. **Not checked:** a real post that is both with several siblings and
children, a phone and touch scrolling, keyboard focus on tiles in a scrolled
row, the second row's duplicate current post for screen readers.

**Step 5 follow-up (2026-12-11).** The first tile's outer edge lines up with the
summary text and the section heading (both at x 41 in the dev matrix): the
box's padding is gone and each row is pulled out by the 0.25 rem it keeps for
the current post's frame. Where the current post is the first tile, its frame
reaches about 4 px left of the text; its tile stays in the column of the tiles
above and below.

**Step 5 second follow-up (2026-12-11).** In the compact view the second row
has its own caption on a line above it, in the summary's type: "Has N
children", or "Parent of N children" when the post has no parent (then it is
the only text), and "Has children" while the board is still being asked. The
summary above the first row leaves the children out, so nothing is said twice.
The caption marks the row as a different relation, not a continuation of the
first row's grid. Checked in the dev matrix at 24 and 21 rem.

**Step 6: tags (2026-12-11).** `options.tagOrder` (category keys, merged with
the known ones: unknown keys dropped, unlisted categories follow in their usual
place) and `options.tagTools` (`false` hides the add-to-search and exclude
buttons; the wiki button stays) in `tanaka-post-viewer`. Which category a tag
belongs to is still decided in the usual order (a tag that two categories list
stays in the first); only the order the groups are drawn in changes. A taxonomy
grouping of the general tags remains a possible upgrade (see the plan).
**Checked in Yab** (Danbooru post 7942847): the default order, a custom order
with the buttons off (35 wiki buttons, no search buttons) and an order with an
unknown key. **Not checked:** a phone, `post-tags` shortcut with the buttons off
(it focuses the first tag link, which is the name).

**Step 7: stage options (2026-12-11).** Three more entries in `options`
(`modules/postViewer.ts`): `zoomDial` (default on; off stops drawing the dial,
its shade and its readout, while the zoom itself and the cursor are untouched:
the cursor hides only under a dial that is drawn), `originalFirst` (default
off; the stage shows the post's original file at once and the sample is not
requested; a post without a separate original, or a video, is unchanged; the
`v` key still switches to the sample and back) and `stageGlow` (default on; off
leaves out the glow and grain layers). The glow is still computed in the
background with the layers gone, because `copyImage` uses its result as the
check that the board sends CORS headers. **Checked in Yab** (Danbooru post
7942847): with all three set, the image's `src` is the original, only the
original was fetched (no `sample-` file in the resource timings), the quality
line says "Original", neither glow nor grain is in the DOM, and a Ctrl+wheel
zoom zoomed the image with no dial or readout and the cursor left alone; with
the defaults the sample loads, both layers exist and the dial and readout
appear. **Not checked:** copying the image with the glow off, an original that
fails to load (the stage then falls back to the sample; written, not seen), a very large original on a slow connection, a phone.

**Actions sizing (2026-12-15, prototype).** The three tracks used to centre
content-sized controls, leaving Favorite at 74 px even in a 344 px row.
The shared tile grid stretches buttons across each track and aligns icons at
the top when Add to Album wraps. In Chromium the viewer settings preview at
248, 344 and 600 px row widths measured 77 × 93, 109 × 74 and 195 × 74 px
per button at the default font size. Kitchen A2 tests the first two layouts
alongside the square and wide samples. Transparent SR effects can use half
the gutter on each side. SSR backgrounds stay within the tile. Physical phone testing remains open.

**Favorite activation (2026-12-15).** The viewer and Controls kitchen share
`modules/favoriteMotion`. A local add draws N/R/SR/SSR at 65/20/12/3 percent,
excluding the last variant when the tier offers a choice. The glass button
uses SVG-only effects at 65/20/15 percent for N/R/SR. Endless Eight and
Nichijou are both SR. Only Endless Eight fits the glass button of those two.
A mirror update or reopening
a favorite never draws again. ZING! uses the heart until removal or unmount.
The original reverse turn handles removal. With reduced or disabled motion
the state changes directly. Local storage records the last visit and flags
Reunion after a 30-day absence, once on the next animated add. This device
state contains no account or post identifiers. Kitchen previews do not
consume the flag. Tested in Chromium with a local offline mirror and blocked
network, including add/remove from both controls, interruption, a remount
after ZING!, reduced motion and a simulated return. No live board writes.

**SVG motion on iPad (2026-12-15).** A physical iPad showed a static
Posts skirt and Account wings, frozen Recents digits, letters visible before
their flicker and cropped moving Favorite stars. Playwright WebKit 27.2
lacked CSS path data animation support. Posts and Account now interpolate
the SVG d attribute on the companion animation's timeline. Recents keeps
ten SVG wires per tube, switches them against the reveal clock and hides
the letters during the collapse. Favorite reserves three times the icon
width and height inside the SVG while keeping its original layout footprint
and scene coordinates.

Tested the built client with simulated touch in WebKit and Chromium at
1180 × 820. Paths changed and reset, digits changed and all letters were
hidden before their return. WebKit captures showed complete moving stars
in Nullpo, Haruhikage and Harapeko. The original freeze and clipping did
not reproduce locally. Retest on the physical iPad remains open.

**Step 8: actions (2026-12-11).** `options.actions` in `tanaka-post-viewer`: a
list of `{ id, visible }` merged with the known actions (`mergeActions`; unknown
dropped, unlisted appended with their default). The ids are `share`, `album`,
`favorite` (shown by default) and `copy-image`, `copy-link` (hidden by default),
and only what has no other place in the page is offered: the board, the source
and the original file keep their own links. `postInfoActions` draws the list
(three columns, rows wrap) and no longer exposes its controls; it exposes
`openAlbumPicker`, `addToAlbumIndex` and `setFavorite`, which do nothing when
that button is not drawn. The two copy buttons call the page's `copyImage`
(now also callable with no key event, in which case a selected text is not
left to the browser) and a new `copyPostLink`; both report through the line
under the buttons as well as the live region (the keyboard shortcut now does
too). New icons `copy-image.svg` and `copy-link.svg` (akar-icons style, drawn
at the other actions' size). The "Original file" link in the tools row keeps only
its icon when the row is under 19 rem wide (a container query on
`.post-tools`), so it no longer wraps onto a line of its own; its label stays as
`aria-label` and `title`. **Checked in Yab** (Danbooru post 7942847): the default
three buttons, a custom order with two more (Copy link, Favorite, Share, Copy
image, Add to Album), a hidden Share, the 24 rem and 18 rem columns (label
`display: none` at 18 rem with no wrap), and both copy buttons ("Link copied.",
"Image copied"). **Not checked:** the favorite and album shortcuts and the
signed-in buttons after this change, Safari's clipboard rules for the image copy
from a button, a phone, the 19 rem threshold between 18 and 24 rem.

**Temporary settings form (2026-12-11), removed.** A plain dev-only form fixed
at the top of the post page applied every viewer setting live, to try them while
the viewer was built (layout, blocks, actions, facts, commentary, relations,
tags, dial, original first, glow); it was checked in Yab and then deleted before
the merge. `resetPostViewer` and the writable `infoBlocks` in
`modules/postViewer.ts` were added for it and stay for the preferences overhaul.
Until that has controls, the settings are edited in
`localStorage['tanaka-post-viewer']`.

**Step 9: navigation block and swipe (2026-12-11), branch `post-navigation-block`.**
New block `navigation` (`postNavigation.vue`, no heading like `actions`, second in the
default order; `mergeInfoBlocks` now inserts a block a saved list lacks after its default predecessor, so it lands under `actions` for saved configs too). Each row starts with an icon: a magnifier for a search, the page's own icon for favorites, recents and albums, the pools icon for a pool. Row 1 is the list the post was opened from (`gallerySequence`,
which gained `hasMore()` so the block can tell whether the grid has another page
without asking for it): its tags or its page title ("Favorites"), "3 of 40" (with
"+" while more can load) and previous/next buttons that call the page's
`neighbour`, the same step as the `a` and `d` keys. It is absent once the post is
not in that list. Then one row per pool the post belongs to
(`board.postPools(post)`): the pool's name linking to the gallery search `pool:ID`, "n of N" and
two `RouterLink replace` buttons to the neighbouring posts, so back still leads to
the list. Danbooru's post JSON no longer carries `pool_string`
(observed 2026-12-11 on post 12742596, which is in pool 2181), so one request
`/pools.json?search[post_ids_include_all]=POST&only=id,name,post_ids,post_count`
returns every pool of the post with its ordered ids. Moebooru names the pool ids
in `post.pools`; each is read with `/pool/show.json` and `post.json?tags=pool:ID`
(limit 500; a longer pool is cut and a post beyond it shows the name without
buttons). Reads are cached per board and post (`modules/postPools.ts`). The
block hides itself (`empty`) when it has neither a list nor a pool. Swipe: in
`endSwipe` a horizontal swipe (80 px, 1.8 times more than vertical) on a
zoomed-out picture steps to the next (left) or previous (right) post when the
list has one that way; with no list, or at its first post, a swipe right still
leaves the post as before. A swipe that starts on a button, link or video is not
ours. Zoomed pictures never reach this (`startSwipe` ignores them). The post
page has no keys for pools yet. The board proxy (`server/board_proxy.go`) had to learn the two reads (`/pools.json` for
Danbooru, `/pool/show.json` for Moebooru); until then no pool ever showed. **Checked:** typecheck, build and
`go test`. **Not checked
in a browser or on a device:** the block's look in either side layout, pool rows
on a real Danbooru post, the swipe, `replace` between pool posts; Moebooru's pool
reads are written from its API description and were not run (Konachan refused
a plain request).

**Step 10: swipe and steps as a carousel (2026-12-11), branch `post-swipe-carousel`.**
Before, a swipe only called `neighbour()` on release and the new post appeared
after the route change. Now the stage draws the posts either side of the current
one (`ghosts` in `pages/posts/[board]/[id].vue`) as two extra `img` elements in
the picture's own grid cell (`grid-area: 1 / 1` on the stage's `img` and `video`, so
they are centred and sized as it is), a stage's width plus 16 px away. Their
source is `stageSource(post)` (sample, else the original of a non-video, else
preview) of the `Post` the grid already holds in `gallerySequence.posts()`; no
extra request is made, and they are rendered only once the current picture has
loaded so they never compete with it. No ghosts while zoomed or with reduced motion.
- **Drag.** `moveSwipe` has a third mode, `slide`, chosen after 6 px when the
  drag is more horizontal than vertical, the swipe did not start on a control
  and `canStep` allows that direction (otherwise the old modes: swipe right
  with nothing to step to still leaves the post; pull down is unchanged). `slide`
  (`x`, `mode: idle | drag | glide | snap`) moves the picture and both ghosts with the
  `translate` property (zoom uses `transform`, pull uses `translate` too but never
  together with a slide). Past the loaded posts, or with no post that way, the
  picture follows at a quarter of the finger's distance. Release commits at
  `min(80 px, a quarter of the stage)` or a fling over 0.45 px/ms (the old ratio
  of 1.8 is gone since the direction is decided up front); else `settleSlide` springs back.
- **Steps.** (Stepping no longer toasts "Post #N, M of K": the navigation block shows the position and its "n of N" is a polite live region for screen readers.) `neighbour()` (the `a`/`d` and arrow keys, the navigation block's
  buttons, a committed swipe) calls `glide(step)` first: the track moves one
  slot with `--dur-glide` (280 ms) and `--gallery-ease`, the curve the grid's tiles
  use for keyboard focus, from wherever the finger let go. Then the handoff and
  `router.replace` run, and after `nextTick` the track returns to 0 with
  transitions off (`snap`), so the new post is already in place and nothing
  flashes. A post that had to be loaded from the next page (`sequence.more()`)
  has no ghost yet and simply replaces the picture. `stepping` now covers the
  whole step, so a second swipe or key during a slide is ignored.
- **Posts that cannot be shown.** A neighbour with no picture at all (a post
  hidden behind a Gold account) is still a slot: `ghostOf` gives it
  `{ unavailable: true }` and the stage draws the same "Media unavailable." mark
  it draws for such a post (`.stage-ghost-empty`, a grid cell of its own); a video
  without a preview is an empty slot. The stage's own message (that mark) is
  the `mainElement()` too (`ref="mediaMessage"`), so it can be dragged and glided
  away like a picture. Before, no ghost meant the drag resisted like the end of
  the list and nothing moved when stepping from such a post. `.stage-message`
  now has `grid-area: 1 / 1` as the picture has, or it would have fallen to a
  second row beside the ghosts.
  The ghost draws the mark still standing (not `failed`), so it is the
  mark's first frame: the main mark that replaces it after landing mounts
  failed and falls then, in view, the same as when such a post is opened any
  other way. (Drawing the ghost already fallen made the fall play twice, or not
  at all with a `still` prop that was tried and removed.)
  The pull down to leave works on that mark too (`canPull` takes the picture or
  the mark; `pullStyle` shrinks the mark about its own centre, where the image
  scales from its corner), with the mark's own `translate`/`scale` transition
  for the spring back. The mark is not animated by the pull beyond that, and
  there is no tile-bound view transition name on it, so the way back to the grid
  has no picture to carry into the tile.
- **Original first.** While a step slides, `deferOriginal` keeps the sample on
  the stage (`originalAtOnce` is empty); `releaseOriginal` then decodes the
  original in an `Image` (with `originalLoading`, so the progress line and the
  "Loading original" label show) and lets it replace the sample.
- **Glow.** Two layers (`glowLayers`) take turns: a new glow is painted on the idle one and
  the 500 ms opacity fade crossfades them, started after `whenIdle` as before;
  the old glow stays until the new one is ready (a board without CORS turns it off).
- **Motion by hand, interruptible.** While the carousel moves, `paint(x)` writes
  `translate` straight onto the picture and both ghosts (`data-side` says which
  side a ghost waits on), bypassing Vue so a frame costs no render; `engage()`
  turns the picture's CSS transition off and `release()` hands everything back
  to Vue with the picture in the middle. A finger that lets go starts `fly()` with
  its speed (px/s of the last move, 0 if it rested 100 ms before lifting): a
  critically damped spring (stiffness 420), integrated in 1/240 s steps from
  `requestAnimationFrame`, resting within 0.4 px. A key or a button has no
  finger and runs the same move as a Web Animation, 280 ms with
  `--gallery-ease`. Either way `flight.stop()` freezes the picture where it is.
  `startSwipe` calls it, so a touch during a slide **catches the picture**
  (`swipe.origin` is where it was; the drag continues from there) and the step
  that was flying ends without changing the route (`glide` returns `'caught'`).
  Once the slide has arrived and the route is changing (`committing`), touches
  are ignored. Lifting a caught picture without moving settles it by position.
- **Where it goes on release** (`releaseTarget`): the direction the finger was
  going decides before where it is. Fast (over 0.35 px/ms, and moved over 24 px
  or caught): the post that way, unless the picture sits more than 30 px toward
  the other post, which returns (drag far left, flick back right comes back and
  never goes to the previous post). Any fresh speed over 0.12 px/ms against the
  side the picture is on also returns. Otherwise by position: past
  `min(80 px, a quarter of the stage)` goes on, else back.
**Checked:** typecheck and build. **Not checked in a browser or on a device:** the
drag, fling and spring-back on a phone, the keyboard and button glides on
desktop, the first and last post, a step across a page boundary, videos beside
pictures, original first, the layout below the stage (ghost alignment), the
glow crossfade and a quick second swipe.

## Selects on iOS (2026-12-12)

**Observed (physical iPhone):** a `<select>` keeps focus after its picker
closes, and the next tap on it only takes the focus away; the picker opens on
the tap after that. A bare select on `/kitchen/controls` (F1) does the same,
so it is Safari's behaviour, not the `.trigger.select` wrapper. Removing the
wrapper's press scale and touch ripple did not change it.

**Implementation:** `modules/selectTouch.ts`. On touch, a select blurs once a
value is chosen (`change`), and a pointerdown on a select that still holds
focus (the picker was dismissed without a choice) blurs it first, so the same
tap opens the picker. Mouse and keyboard are untouched.

**Verified on the iPhone:** choosing a value and tapping again reopens the
picker. **Remaining:** choosing the same value or tapping beside the picker
releases the focus only after a short delay, and a tap inside that delay is
lost. Accepted for now.

## Header under the iOS status bar (2026-12-15)

**Observed.** In an installed PWA (`black-translucent`) on iPad the desktop
header was `--header-height` tall from `top: 0`, while the layout below it
(`.safe-area-widescreen`, `.modal-mount`, the post page) already assumed
`--header-height + --safe-top`. The header's buttons and the strongest
progressive-blur layer therefore reached under the status bar.

**Implemented.** `theHeader.vue` is now `--header-height + --safe-top` tall with
its content padded below the safe area. The blur layers still start at the top
edge: iOS blurs content under the status bar progressively as well, and a blur
that stopped at the safe area would stack two blur bands with a visible seam.
`.status-bar-shade` is unchanged. The build and typecheck pass; this is not
yet checked on a physical iPad or iPhone.

**Sticky and fixed offsets.** `--header-bottom` (`--header-height + --safe-top`,
`styles/main.css`) is where the wide header ends. Everything that sticks under
it or sizes itself to the space below it uses it instead of `--header-height`:
the gallery settings panel, the post stage and its column handle, the viewer
settings, preferences and recents side columns, the shortcut editor bar, the
kitchen controls bar, and the modal's maximum height. Before, on an installed
iPad PWA these sat `--safe-top` too high and stuck to the header after a
scroll. The build and typecheck pass; not yet checked on a physical iPad.

## Videos and ugoira (2026-12-15)

**Observed.** Danbooru gives a video post the same `.mp4` as `file_url` and
`large_file_url`, and an ugoira a `.zip` original with a `.webm` sample. The
stage tested only the original for a video, so an ugoira put its WebM in an
`<img>` and showed "Media unavailable". A video beside the open post drew its
mp4 as the carousel ghost picture, and a video tile in the gallery fell back to
the 180px preview. The favorites copy fetched a video's mp4 as its "sample".

**Implementation.** `modules/postMedia.ts` decides what a post plays
(`playableFile`: a video original, else a video sample) and its still picture
(`stillFile`), and gives a video or an ugoira the 720px Danbooru variant
(`videoStill`, from `thumbnail(post, 'medium')`). The stage plays an ugoira
silent and looping, starting on its own unless motion is reduced; other videos
keep their controls, sound and no autoplay. The poster, the ghost picture, the
gallery tile past the preview fidelity and the favorites copy use `videoStill`.
The peek names an ugoira's kind "Ugoira" instead of ZIP.

**Verified** in desktop Yab against Safebooru: ugoira #12766468 plays its WebM
looping and muted with the 720px poster; video #12770337 is paused with sound
and the 720px poster; an `animated` search draws the video tile from the 720px
WebP with no broken tiles. Not yet checked on a phone or a physical iPhone
(autoplay of the muted ugoira with `playsinline`).

**Stage player (2026-12-15, second pass).** On iOS a swipe to the next video
showed the pause button as if it played, and it needed a press to start
(physical iPhone, reported by the user). The stage reused one `<video>` and
swapped its `src`; it is now keyed by its file, so each post gets a new
element. On desktop the player started at the browser's default size and grew
when played (WebKit loads no metadata before play): it now takes the post's
shape up front (`--video-ratio` from the post dimensions, `aspect-ratio`, width
`min(100%, --media-max-height × ratio)`), filling the stage like a picture.
`--media-max-height` replaces the three per-layout `max-height` values. Volume
and mute carry over between videos (`tanaka-video-sound`), and a post tagged
`looping_animation` loops. Verified in desktop Yab: a 1280×720 video on an
816 px stage draws 816×459 before it plays. The iOS fix is not yet confirmed
on the iPhone.

**Ugoira loop (2026-12-15, third pass).** Reported: on desktop an ugoira
either did not play with a dead player or did not loop; on the iPhone it looped
twice and stopped, and play replayed it once. Danbooru encodes an ugoira's
sample as full-range VP9 (`color_range=pc`, BT.470BG, from Pixiv's JPEGs).
Chromium (Yab, Chrome 156 on macOS) decodes one frame of such a file and ends
at once; with `loop` it seeks to the start forever, and on autoplay it can
reach the end without sending `ended` (unpaused, `ended` true). Proved with
local variants: the same clip re-encoded to TV range, or with only the range
bit of the VP9 key-frame header cleared (`vp9_metadata=color_range=tv`), plays
in full; changing only the Matroska Colour element does not. An ordinary
Danbooru WebM (TV range) and MP4 play.

`directives/ugoira.ts` (`v-ugoira`, on the stage and the tile) drops `loop` and
restarts the clip itself on an end, read from `ended`, `timeupdate` and a check
300 ms after `playing`. An end with at most one frame drawn
(`getVideoPlaybackQuality`) or before half the clip's length fetches the WebM
(the CDN allows CORS), clears the range bit in each key frame
(`modules/webmRange.ts`, one byte per key frame) and plays it from a blob URL;
24 repaired clips are kept per page. The repaired clip reads full range as
limited, so it shows about 16 % more contrast with the extremes clipped; a
browser that plays the file keeps the original. Verified in Yab: ugoira
#12765030 and #12766468 loop from the repaired copy, pause and play work, and
four ugoira tiles in an `ugoira` search loop with All. Not yet checked on the
iPhone, where the manual loop is meant to replace Safari's failing `loop`.

**Stage player (2026-12-15, fourth pass).** The browser's controls covered
the whole video on iOS and, in Chromium, their bar came back on every loop,
since the loop is driven by script. `components/stageVideo.vue` replaces them
(see the Stage exception in docs/design-system.md): an ugoira has no controls,
pauses on a click or tap and shows a glass play button while it stands still
(which also covers an autoplay that iOS refused); a video has a glass bar with
play, time, a seek `RangeSlider` (live seeking with `fastSeek` where there is
one), sound and full screen. Full screen holds the player and its bar; an
iPhone only has the video's own full screen, with the system controls. Keys:
`k` or Space play and pause (Space keeps its own job on a focused button or
slider), `m` mutes. Swipes now start on the video too; the bar's buttons and
slider stay controls. Verified in Yab: the play button starts the video, the
bar hides after 1.8 s of playback and returns on mouse movement, the time and
slider follow playback; an ugoira pauses on a click, shows the play button and
resumes from it, and `k` pauses it. Not checked on the iPhone.

**Loop toggle and video zoom (2026-12-15, fifth pass).** The bar has a Loop
toggle (`aria-pressed`), on at first for a `looping_animation` post; the choice
holds for that video only. The bar no longer wakes on `play`/`playing`: a loop
sends them on every pass. Only the user's actions (play, pause, loop, mute,
mouse movement, a tap) show it. The pointer hides during playback for a video
only; an ugoira keeps it, since it has no bar to bring it back. The stage zoom
now takes the video too: `pinchZoom` gets the picture or the stage video
(`zoomTarget`), the player applies the transform to its `<video>` and not to
the bar, and the zoom pill, the dial and the zoom keys work for it. A click
still plays or pauses, and a drag that pans does not count as a click. The
original-file swap stays for pictures. Verified in Yab: Loop sets `loop`, the
bar stayed hidden through a loop, the pill's Zoom in scaled the video 1.5×
with the bar untouched, `0` fitted it back, and `z` announced full size (the
1280 px video already exceeds native size on a 2× screen); the ugoira keeps
the cursor. Wheel and pinch on a video, and a real `=` key press, not checked
(a synthetic `=` does not zoom a picture either).

**Toggle on state (2026-12-15).** The Loop toggle showed no state. In
`base.css` the toggle rule (`aria-pressed`/`.is-on` gets `--fill-tint`) stood
before the plain fills of `.button` and `.button-quiet`; all are `:where()`
rules of equal weight, so the later fills always won and no toggle button
showed its tint (since the rule was written). The toggle rule now follows the
fills, so every toggle button and chip takes the wine tint as the design
system says (pin search, tag add/exclude `.is-on`, commentary translation…).
Inside glass a toggle that is on takes the sunset with a white glyph instead.
Verified in Yab on the Loop button only; the other toggles need a look.

**Moving thumbnails.** Interface → Gallery sets which tiles move (`gridMotion`:
none, GIFs, all; default GIFs as before) and whether they move only while the
pointer rests (hover delay) or a finger holds the tile (`motionOnRest`, off).
Holding uses the grid's long press: with the hold set to Preview it plays
beside the card, with Nothing it only plays; System menu keeps the system's
menu. A tile always draws its still (Danbooru's 720px WebP, static even for a
GIF) and puts the GIF or a muted looping `<video>` above it, faded in on
`load`/`playing`, and only while the tile is in view and not blurred. Verified
in desktop Yab with All: the one video in view played muted, three GIFs ran,
nothing moved off screen; with motion on hover nothing moved until a pointer
rested, and it stopped on leaving. Touch hold not yet checked on a phone.

**Open.** The favorites copy fetches with `fetch()`, whose `destination` is
empty, while the worker stores only `destination === 'image'` requests; whether
the copy reaches the media cache at all needs a check with `npm run preview`.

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
