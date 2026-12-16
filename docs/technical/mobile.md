# Mobile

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
