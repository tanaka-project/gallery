# Navigation

## Desktop page height

From 1025px `main` is a border box, `.page` and sign-in end
with 3rem, the post page with 1rem, and the gallery with the sticky panel's
0.5rem. Sign-in subtracts the header from its minimum. The gradient SVG is
fixed. Mobile keeps the pill clearance.

## Profile links

Desktop and mobile share the Help and About footer for guests and signed-in
users. Keep its outer links in place when Kitchen appears. The signed-in
desktop account chip swaps the avatar for an up chevron while open. Sign out
sits beside the identity. Below sync, Preferences shares a row with Private
session and Data saver. Both toggles stay in the menu, update the same refs
as Preferences and retain their own colours on active settings routes.
Guests see only Data saver in the popout and no Private session in Privacy.

## Dev mode

The Konami code (`modules/devMode.ts`) toggles dev mode per browser, in
every build: ↑ ↑ ↓ ↓ ← → ← → B A on a keyboard, or the eight arrows as
swipes on touch. Its capture listener swallows the closing B and A so they
neither reveal blurred ratings nor turn the page; the arrows keep moving
focus. Text fields are ignored. Dev mode adds a Developer group to the
palette and a Kitchen link between Help and About in the shared
account footer. `/kitchen` lists every page in `pages/kitchen/` by
its title, so a new kitchen page needs no link of its own.
The kitchen routes join the router only in dev mode (`router.ts` adds and
removes them), so without it their paths fall through to Page not found with
the URL kept. Turning dev mode on reopens the page in view; turning it off on
a kitchen page goes to the gallery.

About also toggles dev mode after seven taps on the version number.
A gap over 1.5 seconds resets the count. Feedback begins on tap four.
Check the Kitchen link beside Changelog appears and disappears on toggle.

**Konami swipes (2026-12-18):** touch events, not pointer events, because
iOS cancels the pointer when the page scrolls. Use eight separate finger
strokes, each at least 28 CSS pixels along its main axis, with drift up to
75% of that distance. Each stroke must finish in under a second, with at
most three seconds between completions. Ignore taps and cancelled strokes.
Check both toggle directions on /kitchen. Physical iPhone testing is pending.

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

**Recents history.** The centered selector offers Timeline or a paired
Posts & Searches view above 1024px. On smaller screens the flat views have
separate tabs. All views share the same page width. Remember the view for the tab and maintain
separate scroll positions. The gallery pill on Timeline controls its own
continuous 64–600px target row height and Justified/Square shape. Above 700px its
popout also chooses Side by side or Full width. The last row stays left
aligned. Timeline uses the shared Post renderer, the grid's lift
(`--tile-lift-*`, which the peek card reads to clear the grown picture) and
the post peek card. A visit's head is one hanging core row with its time.
Above 700px its actions (the search menu, the checkbox while editing) sit
in a gutter across the rail and the context takes the full width when not
side by side; on the phone they end the row.
Respect reduced motion. Check the phone dock remains the sole navigation
on Searches even though that view has no gallery pill.

GET /activity/timeline pages 20 whole visits by latest activity. A post
appears once per visit in first-open order. Reopening updates its last seen
time. GET /activity returns the latest 100 distinct posts and 50 distinct
searches across visits, plus independent pins. Legacy rows have no visit
and remain in these flat views. Never infer a source from time proximity.
Migration 19 changes gallery_activity in place and moves pins to
pinned_searches in one transaction. Run the matching backend against
this schema. Earlier activity handlers depend on the old unique constraint
and pinned_at column.

**Recording searches.** The tab queues writes to POST /activity. Each
successful search returns its own visit token, even for an identical
query. A change while tuning replaces that draft by ID. Scrolling beyond
the first screen, Load earlier, leaving the grid, pinning or a two-minute
pause ends tuning. The next edit starts a new visit. The server also
refuses replacement after a post has been attached or while pinned.
The viewer, its neighbours and a return to the same grid retain the visit.
Delay the initial account response past the first results and check that
the first post still sends the search visit token. Signing out or changing
accounts must discard that token.
Empty searches, rating or order alone, and disabled search recording
start a context without storing query data. Other grids start visits
on the first recorded post. Migration 20 adds source references to history.
Pool links use the post board and pool ID, with a snapshot of the title.
Resolve album names under their owner or through the original share.
Keep only the share digest and internal album ID in history. Revoking and
reissuing a share must never grant the earlier visitor the new link.
Older visits without IDs can only open the source list. Never guess which
album or pool a post came from. Each accepted write flashes
the desktop Recents charge for 0.9 s subject to the motion and lighting
settings.

Edit on Timeline selects whole visits with checkboxes, and POST
/activity/remove takes up to 100 of them as `visits`, with one Undo for all.
Posts and Searches remove every
occurrence of the selected items across visits. Removing searches leaves
viewed posts intact and vice versa. Select all covers displayed records,
while clearing a kind includes entries beyond the latest 100 posts or 50
searches. POST
/activity/remove only affects the signed-in account's history. Keep pins,
albums, favorites and the synced library separate. Search actions in both
Timeline and Searches are a PopMenu (a sheet on the phone, also opened by a
sideways swipe on the row) with pin, Edit search and remove. In Timeline,
remove acts on that visit; in Searches it removes the search from every visit.

Each confirmation says what leaves and what stays (a visit, a search or post
from every visit, a mixed selection, a clear), and the Undo bar names what was
removed. Undo is available for ten seconds, shown by its countdown line. POST /activity/undo consumes a one-use
token scoped to the account. The process keeps only its latest snapshot
for up to 30 seconds, so a restart or another removal invalidates it.
Restore IDs and dates for stable ordering and preserve later visits and pins.
Check mixed selection, clearing beyond the shown entries, and cross-account isolation with
TestBoardAccountsAlbumsAndActivityRoundTrip.

**Recents recording.** The desktop and mobile microwave share the same
recording flags as activity writes. Both enabled leaves it unmarked. A crossed
eye or magnifier identifies the disabled category. The amber glyph sits in
the microwave’s lower-left cutout with a slash in the outline color. Stop
means both are off. Draw the cut outline as an open path with round caps.
Only clip the charge animation. On iOS Safari, clipping the sprite also
trims the outside of its stroke. Check the three outer corners and both
stroke ends in the mobile menu with Private session active.
Private session overrides these device settings with Pause in the current tab.
The link's accessible name and tooltip explain the badge. Recents links to
Privacy and identifies any settings that will remain off after the session.
Check all eight combinations with `node --test tests/recentsRecording.test.mjs`
from `client/`.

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

**Search panel (2026-12-17).** `components/searchPanel.vue` serves the
gallery's column, the header's search popout on other pages and the phone's
sheet. Its title chooses the scope (All boards, Favorites, a board). One list
under the field shows the tags of the gallery's loaded posts
(`modules/galleryResults.ts`), suggestions while typing, or recent searches.
What is typed waits, as in a booru's tag string: Enter adds the typed tag or
the chosen suggestion, and runs the search only from an empty field; the lens
and Ctrl/⌘+Enter run it at any time, the latter landing on the first result.
Until it runs, the field pulses and a glint runs through the lens (a masked
white copy, since an animated SVG gradient stands still in WebKit). Every
other change runs at once while the page shows the panel's search (the
gallery, Favorites or an album): a tag picked from the results, a chosen tag excluded
or removed, Clear all, the scope, a rating, the sort, a criterion, and a
typed number once it is left. Such a run keeps the phone's sheet open; each
change is a step for Back. On a post or Recents everything waits. On desktop, ↑ from the empty field opens recent searches above the
field, which moves down to them; Escape closes them, and ↓ from the newest one returns to the field in the tag mode, where typing works (chosen tags take focus and block it). Only the next ↓ goes on: to the first chosen tag when nothing is typed, to the suggestions for the typed text, whose first one is ready. Typing while they are open narrows them to the searches whose tags or board contain every typed word, and Enter with no match adds the text as a tag and closes them. On the phone ↑
walks the chosen tags. Choosing a recent search replaces the whole search,
board and criteria included, and runs it. While the field shows the search
the page shows, a pin button takes the history button's place; Clear all or
any change brings history back, and desktop ↑ reaches it either way. Pinned
state is shared by every panel (`modules/pinnedSearch.ts`). Recents' "Edit
search" fills the popout or the sheet, never the gallery's column.

On the desktop the panel is one sticky box the window's height, in a column
beside the grid, with nothing above it: each page's title is the panel's
scope. A box that sticks cannot grow as a header above it scrolls away
without jumping. Commit d3a2e88 has a version that can: two sticky layers,
the top one always full height and the filters on the window's bottom over
its foot, with `--panel-lift` for how far a header holds the panel down
(`searchPanel.vue`, and the prototype at
`client/src/pages/kitchen/search-panel.vue`). Bring it back from there if a
page needs a header over the panel or a panel that shrinks.

A grid replaced by a new search must not take the request to focus the first
result: `postList.vue` keeps it until its first tile is placed, and the panel
raises it after the navigation's render.

**Verified.** Playwright Chromium and WebKit on an isolated server with a
synthetic account covered the sticky column at the page's end, suggestions,
metatags becoming criteria, running from an empty field, Ctrl/⌘+Enter
landing on the first result, ↑ to history and Escape back, pinning, a scope
change to Favorites, the popout on Recents with `q` and Edit search, and an
emulated iPhone 13 adding, running, opening a post and returning; and the
at-once changes, with typed tags and a typed width waiting, on desktop and
the emulated iPhone. Physical
iPhone Safari remains open.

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
Ctrl or Cmd with the wheel zooms. The viewer and avatar cropper share
`imageWheel.ts`. Check line/page units, legacy notches, near-integer macOS
wheel steps and vertical openings of at least 16 px. Small identical steps
35–650 ms apart can identify a slow wheel after the first event. A small
opening followed by continuous motion stays a pan through acceleration.
Each nonzero deltaX keeps new scroll gestures panning for two seconds.
Modified zoom bypasses detection.

Retest slow wheels in Linux Helium and both devices on macOS. A fast
vertical trackpad opening can resemble a wheel and an isolated small wheel
step can resemble a pan. Synthetic events cannot verify hardware.

The dial follows user zoom rather than post resets. Test near the stage
edge and check that it fades after a gesture. In scoped Vue styles, check
the generated animation name when a keyframe fails to play.

**Open.** Repeat with a real trackpad pinch, iPhone pinch and double tap.
Synthetic events and computed cursor styles do not verify physical input.
