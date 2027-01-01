# Mobile

## Mobile pill and the scrolling sheet

**Closed dock.** On iPhone the fixed variant felt best, with residual lag
during Safari toolbar changes and no issue reported in standalone. Keep
the closed dock fixed outside the wrapper transform. Open sheets retain
their visual viewport geometry.

**Safari edges.** Physical iPhone Safari showed gallery content behind
both bars with Slim. Moving the sky alone did not help. Keep the fixed sky,
grain, status shade, empty modal mount and full-screen sheet wrapper out of
the resting mobile browser layout. Preserve sheet exit before hiding it,
and check entry from rest and immediate reopening. The top seam was visible
even without our shade. The toolbar fill returns across the entire
width when the menu opens on iPhone. Keep the sheet full width from the start
in both browser and standalone. Animating width caused visible stutter
during expansion. Only the gradient, corners and content offset vary.
Omit the mobile pill shadow to avoid toolbar clipping.
Check the half-open corners and the return to the gallery. Keep Appearance
centered on the dock in browser and standalone.

**Home avatar.** Sticky tracking was smoother on iPhone. The scroll
layer draws the avatar after the opening morph. Its zero-height anchor
precedes the panel.
Home content travels with the sheet throughout the gesture. The avatar,
signed-in name and actions park. The heading shares the avatar center
threshold and stays in its grid slot. Long names truncate on one line. Mask only the moving rows and clip hidden hit targets. Keep the sheet gradient visible behind the name and side controls. Check the first row in a short guest menu and a long
Pins list in both directions. Pull down to bring the first rows back.
Keep the hidden dock aligned for closing from any position. Home uses the
same bottom inset at both ends. Home opens over 760ms on easeOutExpo.
The dock eases in briefly before following the same exponential tail. The pill spring settles at 520ms. Direct drag dismissal and Pools
keep the 280ms glide. Backdrop taps close Home in 460ms. When released
at or above half height and carried below the threshold by inertia,
Home takes over in 340ms using the latest scroll speed. Align the dock
before closing and replace the scrolling spacer with its visible height
under overflow: clip. Inject a late scrollTop change during the exit and
check that the upper edge keeps moving down until hidden. Check this handoff on physical Safari. In the
WebKit simulation, suppress intermediate scrollend events from discrete
scrollTop assignments to model one continuous fling. Hand off to sticky on touch or wheel immediately.
Home exits by the visible sheet height plus shadow clearance. Check dismissal
from half height, a partial pull and deep scroll. When closing, the outgoing inert avatar must become visible in the dock
before it fades. Check both directions with reduced motion too. Check slow
reversals at both ends, inertia, interrupted opening, mask and topbar actions.

Data saver shares the closed dock’s status row with sync. Its leaf links to
the setting. Private session replaces Home’s glyph with the masked avatar
and keeps the mask on the parked avatar. Check both flags together with
sync attention at narrow widths, then open Search and return to the grid.
Keep the disguise local to navigation, including the desktop account chip.


**Preferences (2026-12-13).** The top back link was easy to miss. In a
recognized settings section the mobile pill now uses the viewer back icon and translucent pill (solid with transparency off)
to open the category list, including on direct links. The list retains
Search. The section replaces the mobile page title. Browser Back follows
history across sections. The page and pill share the section registry.
Without a section hash, compact layouts show the full list and desktop
opens its first item, Account & security.
Verified with simulated Chrome touch at 320 and 390 px, including a scrolled
section, a cross-link, direct viewer settings, and gallery/search return.
Desktop title checked at 1025 px. Physical iPhone Safari remains untested.

**Observed.** On physical iPhone Safari, the mobile pill showed part of the
neighboring avatar and clipped the search icon. Safari's toolbar changing
height could move the pill, and the menu could oscillate when a slow drag
released near the half-open position. Another regression swapped Home and
Search in Chromium. Waiting for scroll momentum to finish could leave the
avatar or the search field visible after the sheet had already passed the dock.

`client/src/components/pill/` selects panes by explicit mode,
centers them in separate layers, and measures the active pane with
`ResizeObserver`. In `client/src/components/theMobileInterface.vue`, the open sheet
tracks the visual viewport. The search field is the same form control moved into the pill.
Opening Search changes the pill's width while keeping its vertical position.
Home returns to half height on a gentle release. Search returns to full
height. Pools retain their short fitted form (`data-fit-sheet`).

**Search entry.** The sheet and list start together. The sheet settles in
400ms on easeOutExpo. The list starts up to 288px short of the end and scrolls to the
first result by the input with easeOutExpo over 760ms. Check interruption by touch,
wheel and typing, short lists, reduced motion and reopening.

**Search pull.** Full Search reserves the input height and dock gap.
A visual viewport over 120px shorter than the layout viewport approximates
an open keyboard. Check focus, blur, rotation and return in Safari and
standalone. Allow native scroll chaining only for pulls starting at the
top of a nested list. Continuous handoff was unreliable on iPhone. Check
that the handle clears the standalone status blur and that the first row
is legible below the board. Test short and overflowing lists, chosen
terms, filters, a reversed pull, and flinging through the list without
accidental dismissal. The sheet must move 36px on a fast downward flick
or 30% of its height (capped at 120px) on a slow pull.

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

## Home and shared controls

Replay only the active navigation icon 320ms into opening Home, including
repeat opens. Cancel pending playback on close. Never trigger the link or
refresh Gallery. Check reduced motion, lighting off for Recents, and pages
without an active tile.

Sign out and both browsing toggles (Sign in and Data saver for guests) are teleported into `#mobile-sheet-topbar`
in the chrome, beside the dock, at the parked avatar's height
(`top: safe area + 1rem`, 3.75rem high). They fade and slide outward as soon as the sheet edge reaches the top of the row
and stay while it scrolls. Sign in scrolls to the embedded form. Keep
Preferences in the navigation grid and the shared footer after sync. When signing in from an open page,
the router turns a visit to `signin` (or to a page that needs an account)
into a request that opens a dialog on desktop or the Home sheet on a phone,
and the page that asked opens after sign-in. A direct visit to `/signin`
still gets the page.

**Open.** Check the parked avatar and the account action row on a physical
iPhone with the toolbar expanded and collapsed, and that the row stays put
while the expanded sheet scrolls.

Use the [design system](../design-system.md) for visual rules. Check
`styles/base.css` when a toggle loses its selected state. Equal-specificity
fills can override the state rule by source order. Exercise Loop, search
pins, tag include/exclude and commentary translation. Ratings use their
own color. Only Loop was checked in the original browser test.

**Open.** On a physical iPhone, check the backdrop blur of glass controls over
the gallery while scrolling, the grain and sky during the sheet gesture, and
the cost of the glow sample. Check which other configured boards allow the
CORS read.

## Touch: no page zoom, pull down to close

iOS Safari can ignore viewport zoom restrictions. `modules/pageZoom.ts`
handles document-level gestures on touch devices. App pinch handlers must
still run. Preserve desktop browser zoom. Check on physical iPhone Safari,
Home Screen and Android that pinch changes grid density or stage zoom
without scaling the page. Pull down to dismiss at fit, then repeat while
zoomed and confirm that the image pans instead.

Tooltips follow keyboard focus only. Safari counts focus that a tap moved
(a card focusing its close button) as visible, so `appTooltip.vue` shows no
tip on focus after a touch or pen press until a key is pressed. Simulated
WebKit draws no `backdrop-filter`, so glass looks clear there; judge glass
on a device.

## Selects on iOS

**Observed (physical iPhone):** a `<select>` keeps focus after its picker
closes, and the next tap on it only takes the focus away; the picker opens on
the tap after that.

**Implementation:** `modules/selectTouch.ts`. On touch, a select blurs once a
value is chosen (`change`), and a pointerdown on a select that still holds
focus (the picker was dismissed without a choice) blurs it first, so the same
tap opens the picker. Mouse and keyboard are untouched.

**Verified on the iPhone:** choosing a value and tapping again reopens the
picker. **Remaining:** choosing the same value or tapping beside the picker
releases the focus only after a short delay, and a tap inside that delay is
lost. Accepted for now.

## Safe areas in installed PWAs

**Observed.** In an installed PWA (`black-translucent`) on iPad the desktop
header was `--header-height` tall from `top: 0`, while the layout below it
(`.safe-area-widescreen`, `.modal-mount`, the post page) already assumed
`--header-height + --safe-top`. The header's buttons and the strongest
progressive-blur layer therefore reached under the status bar.

Keep the header content below `--safe-top` while the progressive blur
extends to the top edge. Stopping blur at the inset produces a seam.
Use `--header-bottom` for sticky offsets and available height below the
desktop header. Check the stage, gallery panel, settings and modal height
while scrolling on an installed iPad PWA. Physical retest remains open.

## Image search results

Keep the mobile preview centered and scale the image and scan canvas together
to fit within 24rem × 11rem. Check a 3:4 portrait, a panorama and a tall
screenshot while scanning and after results arrive. With weak matches enabled,
long source names should wrap with the percentage visible and no horizontal
scroll. Check that the SauceNAO daily API allowance fits on narrow screens.
