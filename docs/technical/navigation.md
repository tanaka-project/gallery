# Navigation

## Desktop page height

From 1025px `main` is a border box, `.page` and sign-in end
with 3rem, the post page with 1rem, and the gallery with the sticky panel's
0.5rem. Sign-in subtracts the header from its minimum. The gradient SVG is
fixed. Mobile keeps the pill clearance.

## Profile links

Desktop guests and signed-in users reach Help and About Tanaka in the
profile footer below the sign-in or sign-out action. Mobile Home keeps
Help in the signed-in top bar. About is last, after any sync summary,
with Help alongside it for guests.

## Keyboard shortcuts and focus

The catalog combines defaults with per-action
overrides stored in `tanaka-shortcuts`. An empty list explicitly unbinds
an action. Removing the override restores the default. The dispatcher,
sheet, palette, sequence hints and shortcut titles all use effective keys.
The editor still shows assignments when dispatch is disabled. Pins and tag
polarity use the same dispatcher while their respective controls have focus.
Single-key suppression checks the first stroke. Number keys use physical
positions to match Czech layouts. See [the editor rules](../keyboard-shortcuts.md#customization).

Keep the dispatcher in `modules/shortcuts.ts` synchronized with the
[shortcut catalog](../keyboard-shortcuts.md). Unbind handlers on deactivation.
A kept-alive grid must not consume keys while the viewer is active. Preserve
native editing, IME composition and unhandled modifier combinations. Check
that a selection still copies and arrows reach a focused video.

**Go to renamed (2026-12-16):** `g g` is Gallery (it was `g p`, Posts) and
`g p` is Pools. Not yet checked in a browser.

**Go to hint (2026-12-16):** pinned searches above destinations with
menu icons, no tile backgrounds, rows split evenly when narrow. Not yet checked in a browser, on a phone or
with many pins.

**Keys checked (2026-12-16):** the shortcuts, including f, shift+f, p, 1–9
and shift+p, work.

**Not yet checked:** ⌘C image copy, a physical Czech
keyboard, Safari and Firefox, the phone dock's ↑, iPad with a keyboard, and
screen readers (VoiceOver, NVDA).

**Recents history.** The desktop list and gallery share a header height.
Below 1025px the segmented control starts on Posts and keeps separate scroll
positions. Searches use the viewer’s ellipsis and a top-layer action list.
Position the popover while hidden before playing the shared spring. Native
toggle events can arrive after the first paint. Keep the timestamp available
for the app tooltip. Edit search fills the
existing search panel, including board and criteria. Post removal belongs
in Edit so the target stays clear of the thumbnail lift.

Select all covers the displayed records in the current view. Clearing a
kind covers older entries beyond the latest 50 too. Both use the signed-in
account’s activity IDs or kind through POST /activity/remove. Clear seen_at
for pins and delete unpinned records. Leave albums and favorites alone.
Undo is available for ten seconds. POST /activity/undo consumes a one-use
token scoped to the account. The process keeps only its latest snapshot
for up to 30 seconds, so a restart or another removal invalidates it.
Restore IDs and dates for stable ordering and preserve later visits and pins.
Check mixed selection, clearing beyond 50, and cross-account isolation with
TestBoardAccountsAlbumsAndActivityRoundTrip.

**Recents divergence meter.** Desktop clicks use the Recents page's activity
response. Repeat clicks replay the reading. Hash ordered board/post IDs,
searches with filters and pinned searches separately within one snapshot.
Ignore timestamps and media availability. Empty activity reads 0.000000.
The top 1% of the hash range gives 1.048596. Navigation rolls use random
intermediate digits. Removal uses a reversible sequence, shown in the
desktop link or the mobile Undo bar. Undo reverses it when the same snapshot
returns.

Chromium with simulated activity and boards covered mouse, keyboard and
phone touch controls, timestamp tooltips, switching popovers without a
visible frame at the viewport origin, and removal and Undo. Physical Safari
remains unverified.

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

## History and return transitions

`installHistoryTransitions` in `galleryNavigation.ts` handles browser history
through `popstate` and a router guard. Match the opening grid's full path
and restore scroll before the transition takes its snapshot. App-initiated
Back already runs its own transition.

Recents refreshes on Back and on menu navigation. Let the return transition
finish before applying the refreshed order and reading together. Check that
a revisited tile moves to the first visual position even when the set of IDs
is unchanged. A reordered first tile must not trigger the scroll adjustment
for a newly prepended page. Reuse masonry positions only for an intact ordered run.

Keep the grid alive so its tile exists on return. Account changes invalidate
the cache. A deactivated component's watchers still run, so guard album ID
and share-token watchers by route. Otherwise an album can fetch the post ID
as its own ID and return empty. Test browser Back and Forward as well as
in-app Back from gallery, Recents, Favorites and private and shared albums.

## Stage zoom

Compute 1:1 from original width divided by fitted CSS width and device
pixel ratio. Measure the untransformed layout box. A bounding rectangle
mid-transition gives the wrong next step. Check a large original and a
small image at DPR 2, including rapid clicks, double tap, fit and the
cursor for the next step. Preserve the focal point.

In automatic mode the wheel scrolls when information is below the picture.
With side information, distinguish wheel bursts from trackpad scrolling.
Ctrl or Cmd with the wheel zooms. In `pinchZoom.ts`, test small opening
deltas and large whole-pixel steps separately.

On physical macOS hardware both mouse and trackpad worked. In Linux
Helium, a slow wheel can still look like trackpad scrolling. The 40 px
opening threshold catches larger steps without taking small trackpad
scrolls away from the page. Synthetic 53 and 100 px steps zoomed while
2–9 px steps scrolled. Retest both devices if changing burst detection.

The dial follows user zoom rather than post resets. Test near the stage
edge and check that it fades after a gesture. In scoped Vue styles, check
the generated animation name when a keyframe fails to play.

**Open.** Repeat with a real trackpad pinch, iPhone pinch and double tap.
Synthetic events and computed cursor styles do not verify physical input.
