# Viewer

## Settings samples

Viewer settings and Kitchen use the local twilight.svg winter cityscape. Keep
the sample square and self-contained so ambient color sampling works
offline without any board requests.

## Opening a post

Without a gallery handoff, fetch the post before comments and commentary.
Retry transport errors after 1, 3 and 6 seconds as in the gallery. Verify
that leaving during a delay cancels the retry and a readable 404 fails
immediately. A gallery handoff already supplies a visible post, so start
details immediately and keep the preview if the refresh fails.

## Post previews

Grid tiles and post links in wiki pages, comments, related posts and pins
share preview behavior. A removed anchor emits neither pointerleave nor
blur. Check `isConnected` before opening and while visible in `postPeek.ts`.
Measuring a detached link places the card in the top left. Desktop synthetic
events reproduced the bug. Remove the anchor both during the hover delay
and after opening.

**Open.** Test a card above the wiki dialog, keyboard dismissal, pen input,
and long press on iPhone and Android. Check scroll and native link menus
with Preview, Nothing and System menu selected. A hold that reveals a
blurred tile should not leave it permanently revealed.

## Tags and wiki

Keep the wiki in a dialog so navigation preserves stage zoom and gallery
return. Artist tags may have an artist record without a wiki page. Preserve
underscores in faces like `o_o`. A linked wiki title may lack a category.
Render first and allow category lookup to finish later. Check nested links,
example posts, back navigation and focus return on narrow screens.

Moebooru tag suggestions use `/tag.json?name=…&order=count&limit=12`
through the same direct read and signed-in relay fallback as other board
reads. The adapter converts spaces to underscores and lists circles and
faults under General in the suggestion menu. All boards still prefers
Danbooru2 for suggestions when available. A simulated response verified the
relay URL, query parameters, and conversion to suggestions. Live board and
physical-device verification remain open.

Boards read the page by exact title: Danbooru `/wiki_pages.json?search[title]`,
Moebooru `/wiki.json?query` filtered to the exact title. The board relay
allows both paths (`allowedBoardPath`). Pages are cached for the session.

In `modules/dtext.ts`, protect code, fences and literal text before
splitting inline block tags onto their own lines. Match link destinations
to the board family. Test a quote embedded in a paragraph, a literal
quote in code, linked examples and a wide table on a narrow phone.
Render parsed nodes in Vue. Never pass board text to `v-html`. Only HTTP(S)
and board-relative links become links.

## Removed posts and information

Missing media alone does not establish deletion. Use the board's post
state. Danbooru can retain an image after deletion and needs a separate
flag lookup for the reason. Moebooru can omit the post entirely. Keep
the status explanation accessible even when Information is hidden.

Check a deleted post, a banned post and a hidden post in the grid, viewer
and album. Verify that missing album items can be removed. Check pictureless
tile text, long source domains and commentary expansion at phone width
and with the keyboard. Live flag lookup and phone checks remain open.

## Comments

`modules/commentThreads.ts` reconstructs threads from leading quotes.
Prefer the quoted comment ID. Older replies may need author and text
matching. Preserve the quote when a deleted or paginated parent is missing.
Strip nested quotes when composing a reply. Match ownership by user ID.
Danbooru2 writes use the connected account. Follow
[Security model](../security-model.md) for authorization and Testbooru requirements.

Reserve end padding for the send button even when a later shorthand
changes field padding. Test a one-line and multiline comment, refused
writes with the draft intact, deleted parents, large threads, relay reads,
keyboard use and phone layout. Live yande.re results were inconclusive.

## Related posts

Keep graph and compact views usable without widening the page. Check
parent and sibling navigation on both board families. On a real phone
inspect touch scrolling, edge fades and the SVG mask in Safari. Look for
clipped focus rings and a one-pixel seam at fractional widths.

## Preferences and viewer layout

Use `modules/postViewer.ts` for the current defaults and saved options.
Merge new blocks and actions into older configurations without losing
explicit ordering or visibility. Check a fresh profile and a saved one.
Desktop side and width apply from 1025 px. In the below layout, forcing
wheel zoom removes normal wheel scrolling over the stage.

Keep the ambient preview probe even with glow disabled. `copyImage` relies
on it to detect cross-origin image access. Check copying with glow off.
Check that unchecking an action shows the same overflow icon in the live
preview and viewer. When actions are hidden, test shortcuts and the phone’s floating
favorite separately. For the lazy shortcut editor see [Offline](offline.md).

## Still image fit and notes

Fit the stage and neighbouring slides using the original width and aspect
ratio, capped at original size. The sample can scale up inside this frame.
Keep object-fit contain and account for letterboxing in the note layer.
Different crops cannot be reconciled from dimensions alone.

N shows regions, pins the first note, then hides all notes. After arrow
navigation N still hides all notes. A second press during loading queues
the first note. The fading Notes button always toggles visibility directly.
Remember visibility in the local viewer preferences across boards and reloads.
Only offer the button and shortcuts on posts with notes. Danbooru’s
last_noted_at is null without active notes. If omitted, check active notes
before showing the button and reuse the result. Empty posts must leave
visibility unchanged and Escape available for navigation. Never carry the
selected region across posts. Danbooru requests up to 1,000 rows. The low bit of bit_flags
selects embedded notes.

Render embedded notes like Danbooru. Scale their 14px reference type from
Danbooru's 850px sample (or the smaller original), even on the original.
Rebuild markup as Vue nodes with the elements, classes and CSS properties of
Danbooru's `NoteSanitizer`. Browsers expand shorthands, so accept a longhand
under its allowed shorthand. Values may use only that sanitizer's functions:
nothing that loads a resource, escapes or reads unknown variables. Absolute
and relative positioning, transforms and z-index are allowed because each
note stacks alone and the note layer clips its content to the picture.
Leave `.note-box-attributes` in place (it can hold the text) and copy only
its opaque background, radius, rotation, alignment and `level-N` onto the box.
Centre content with flex like Danbooru, so oversized boxes overflow evenly.
Inside notes use Danbooru's base font (Verdana), line height 1.25, border-box,
default box colour #FFFFEE and its note element styles, never Tanaka's
global type. Turn authored newlines into `<br>` so `white-space: nowrap`
still breaks lines. Load Danbooru's note fonts from Google Fonts only for
posts that use them. Mansalva and Covered By Your Grace stand in for Scary
and Childlike, which have no Google release.

Find in notes (Shift+N) is available beside the toggle even on a single
note. It temporarily reveals regions without changing saved visibility.
Match decoded text locally, folding case, spaces and underscores. Typing
only highlights matches. Enter, Shift+Enter, Up/Down and the field arrows
step through matching regions with the usual pan and lookahead. Left/Right
edit the query while the input has focus. Escape closes Find. Check both
sides of the toggle/search boundary and zoom controls at 320px width.
Check that a leading `j` keeps its hook, including after scrolling back
to the start of a long query.

Regular regions remain visible while notes are on. Pulse their fill once
on opening in Next order (top to bottom, rightmost first for equal tops).
Skip the cue for embedded notes and reduced motion. Hover for a preview or
tap to pin the non-modal card. While pinned, Left/Up and Right/Down step
between notes, even at zoom. Escape dismisses an active preview or pinned
card. Otherwise leave Escape to the viewer (fit, return to the stage, or
go back). Escape never changes the saved visibility of notes.
Move the same card between regions and shrink it back into the last region
on dismissal. Check fast reversals and
dismissal mid-flight. Reduced motion skips travel and keeps the fade.
At zoom, N opening the first note and deliberate steps can pan without
changing scale. Leave each comfortable axis alone. When an axis needs to
move, include up to two following regions in the travel direction if they
fit. Prefer a card position clear of the next region. Hover and direct
selection never reframe the image. Use a fixed 500 ms ease-in-out for note pans
and move the card with the image.
Dismissal or dragging
stops travel at the current position. Check two clusters of three notes at
3.375×, rapid direction changes, grabbing a moving image and reduced motion.

Check Danbooru 11089958 (embedded, rotated boxes, text inside the box
attributes, every note font) side by side with Danbooru at the same width,
and 3332461 (regular, formatted conversation). WebKit fixtures used public note data over
synthetic images at desktop and phone widths. Physical Safari remains open.
Check V in both directions at fit and zoom, N, stepping, and Escape.
Check hidden notes stay hidden on navigation and a cancelled swipe restores visible regions.

## Swiping between posts

The viewer renders the opening gallery sequence in a native horizontal
scroll-snap track (`.stage-track` with `scroll-snap-type: x mandatory`,
`scroll-snap-align: start`, `overflow-anchor: none`, and
`overscroll-behavior-x: contain`) so both trackpad two-finger swipes and touch
drags use OS-native tracking, inertia and continuous multi-post flicks without
resetting `scrollLeft`. Omit `scroll-snap-stop: always`, which makes Safari's
backward trackpad snap sticky. Keep `.post-stage` non-sticky (`position: relative`,
`overflow: clip; isolation: isolate; clip-path: inset(0 round var(--radius-s))`
with `border-radius: inherit` on `.stage-track`)
inside a viewport-height grid on wide screens where `.post-info` scrolls its own
column: nesting a scroll-snap `overflow-x` track inside a `position: sticky` +
`overflow: hidden` ancestor breaks WebKit's touch snapping, and `clip-path`
prevents composited scroll layers from bleeding past rounded corners in Safari.
On Safari, horizontal trackpad `wheel` gestures drive `.stage-track` directly
through `glideTrack` with momentum-tail absorption so forward and backward
trackpad swipes are symmetric and never trigger WebKit's sticky backward snap,
while touch keeps native `scroll-snap-type: x mandatory`. Pull-to-dismiss must never call `preventDefault()`
on undecided horizontal `touchmove` events, or iOS Safari cancels native
`.stage-track` swipes. Keep ghosts mounted once the initial image loads so commits do
not churn `.stage-track` during Safari's deceleration.

**Installed iOS, stacked layout.** A portrait swipe was reported to move
for a few pixels and stall even without snapping, unlike in a Safari tab.
Keep native snapping and skip the offscreen info fade. If the track stays
within 40 px of its origin and stops moving for 32 ms while the finger
gets at least 32 px ahead, follow the remaining drag via scrollLeft and
glide on release. Check direction reversals, a second finger and interrupted
drags. If no recovery ran, after a half-slide drag or
fast flick, check again two frames after touchend. Only step if still
aligned on the original slide. Check on a physical iPhone that native
momentum never double-steps, short drags cancel, and the first slide still
allows back. The underlying cause and device retest remain open.

Keyboard and button steps
animate `scrollLeft` over 260 ms with snapping temporarily disabled so they stay
crisp instead of using Safari's slow smooth scroll. Only the active post and a configurable ghost window (0–3 posts per side, default 2)
around the current scroll position render media, waiting for the current image
before competing for bandwidth. At zero, load a slide only once it becomes
the closest one during a swipe. Data saver temporarily forces zero, uses still
grid previews and opens samples first. Zoom and native size keep the sample
in Data saver. Only the quality button or V requests a separate original. Omit adjacent ghosts and lock the track while
zoomed, pulling down, or with reduced motion. Commit the route and detail fetch
as soon as the slide visually lands (within 16 px at low speed) or on
`scrollend` (with a debounced `scroll` fallback where unsupported), and
proactively request the next page near the end of the loaded list. Check short
drag cancellation, backward and forward trackpad/touch swipes past 50%,
continuous rapid flicks, keyboard/button stepping, zooming in and out after
swiping, swipes starting on controls or videos, the ends of the sequence, and
vertical pull-to-dismiss at fit. Repeat on a MacBook trackpad (Safari and
Chrome) and a physical phone.

## Favorite and icon motion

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

**Grid favorite keys.** F and Shift+F in a grid act on the tile under the
pointer once the mouse has moved since the keyboard last moved focus, and on
the focused tile otherwise. They go through the outbox like the post page.
The change plays over the tile on the glass star (`favoriteBurst.vue`,
`celebrate` in `modules/favoriteMotion`), which leaves when its scene ends.
The grid draws at 65/20/12/3 percent: N, R and SR from the glass pool, and
an SSR scene takes the whole grid tile as its stage, with the bare star in
place of the glass button. The stage lifts and grows with its tile, and the
star keeps its size. The Controls kitchen's
favorite study can force a rank for every draw on the device ("Favorites
draw"), kept in local storage until set back to Random. A forced SSR on the
glass button alone, which has no SSR scenes, draws at random. Not yet
checked in a browser.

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

## Videos and ugoira

Use `modules/postMedia.ts` to distinguish a playable file from the poster.
Do not feed a video URL to an image when the board uses the same URL
for sample and original. Check consecutive videos on iOS for stale frames
and playback state. Controls should follow user interaction, not reappear
on every loop. Test loop state, pause, fullscreen, wheel, pinch and a real
zoom key. Physical playback checks remain open.

Some Chromium decoders stop after one frame of full-range VP9. Changing
the Matroska metadata alone did not help. Keep manual restart outside the
ended handler because play can hang there.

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

## Local Nakata experiment

[Setup](../../experiments/nakata/README.md#local-avatar-preview). The dev
launcher enables Try mask only when its local Nakata worker is ready. The
session and CSRF protected preview sends only the 256px JPEG to Nakata.
The browser shows that same JPEG, including when the board uses a different
sample. Only Snap & save can change the account avatar. Production builds
exclude the Nakata Kitchen route and preview controls. Check the generated
JS for absence of `/avatar/preview` and `/nakata/annotations` even with
`VITE_NAKATA=1`. Saved avatar rendering stays available in every build.

Check Image, Points, Tailored, Pose and Lids on one crop without another request.
The model produces 28 points, including six landmarks per eye. Coral centres
are their means. Flat maps two anchors to the centres. Depth uses the ratio
of eyelid spans projected along the eye axis to estimate perspective, with a
bounded distortion and a flat fallback for weak points. This is a visual
heuristic, not measured 3D pose. If the detector rejects the crop, show the
default mask and keep any diagnostic points.

In dev mode, Inspect in Kitchen passes the crop in memory to /kitchen/nakata.
Compare Pose with Hybrid (default comparison), Surface, Wrap, Tailored, Phantom,
Flat or Depth. Kitchen's Surface fits a raised bridge and curved temples with
a robust estimate of yaw from nose, temple, jaw, chin and lid asymmetry.
It uses eye roll, a bounded temple scale and Pose's pitch cue. Its angles
are illustrative. With fewer than two cues it falls back to Pose. Check
Wireframe and 36px previews for both directions and a weak chin. The
surface cannot infer foreground objects such as a phone.

Open examples folder reads paired crop.jpg and fit.json files from the
selected directory on-device. Compare current fits with original landmarks
in folder order. Neither saved corrections nor historical paths drive
the automatic comparisons. Reopen the folder after adding examples.

Hybrid starts with Surface and shifts the lower bridge towards the nose
in the eye frame. Fade the measurement near the eye line. Check both
turns, especially examples 1, 3, 5 and 9, at 36px and with Wireframe.
Review mask rates the original Hybrid. Detection, Placement and Shape can
coexist. Looks good and Unsure are exclusive. Older references are unrated.
Move translates, rotates and scales the whole drawing after local edits.
Turn changes surface yaw and carries forward manual offsets. Contour edits
eight independent handles. Landmarks edits a separate copy of the detector
points and reruns Hybrid without mask edits, shifting eye centres by the
change in mean lid position. Confidence still comes from the detector.
Check drag, arrow nudges, Undo, Preview and Reset to Hybrid.

Save review requires a signed-in local developer. The versioned reference
JSON beside the original fit can hold a rating alone, normalized points,
placement and optional mask handles. Reopening the folder loads the latest
review into the editor only. Keep the original JPEG, fit and training labels
intact.

Wrap is a Kitchen-only approximation of a curved surface. With reliable nose,
chin and far temple points, fade out planar yaw and compress the far wing
progressively from the bridge, shifting the bridge towards the nose from a fixed near eye, as the face turns and temple clearance shrinks.
Bend 0% reproduces Pose. Compare both turns at 36px with unadjusted eyes,
including a hidden far eye. The estimated eye pair still defines roll and scale.

Save example writes the clean 256px crop.jpg and fit.json under
`experiments/nakata/out/examples/<id>/` on the local dev server only.
The JSON keeps the prediction, separate optional adjusted eyes and 36px
SVG paths for both displayed masks. Check guides never appear in the JPEG.
Examples are independent of Nakata training labels.

Pose is the fallback when the shell lacks corroborating cues. In the eye frame, blend jaw asymmetry, nose offset,
brow widths and open-eye widths for yaw. For pitch, combine jaw height
with nose, mouth and brow heights relative to the chin. Neutral ratios
approximate local anime sample medians. These are projection coefficients,
not angles. Require two usable signals per axis, cap yaw at ±0.12 and pitch
at ±0.09, and undo both before fitting lids. Check tilted winks, forward
faces and opposing turns at 36px. A wink should drop the eye-width cue.

Phantom uses Depth projection
with taller, less tilted openings. Tailored maps each lid back into mask coordinates
and independently expands the
opening up, down, inward and outward within limits. Check a wink and weak
landmarks retain the minimum opening (80% of Phantom height) on that side at 36px.
Apply the same eye corrections to both masks, drag the rings or nudge
by one source pixel with arrow keys. The 36px delta is relative to the model.
Clear crop or leave the page to discard the inspection. Accept eyes,
Save correction and Save as unsuitable explicitly write a local annotation
containing the crop, prediction and label. No automatic dataset writes
or training. Status shows the current worker and inference timing. Check zoom and pan invalidate old and pending results. Verify the
large and small circles agree. The Chromium fixture used an intercepted
account response with real service output. Go integration used local images.
Physical phones and real signed-in board fetches remain unverified.

Nakata bounded-v2 checks eye spacing and circular clearance independently
of head roll. Recheck a face tilted beyond 45°, a dominant face with a
second at the edge, and an ambiguous pair. Points shows a solid amber box
for the selected face, white dots for other candidates and a dashed mint
square for the landmark input. Selection uses projected box prominence,
not a visibility or occlusion label. Compare the outer rim and transparent
eye openings at 28 and 36 px against dark hair and bright skin.

Project the fitted mask contours into the avatar SVG before applying strokes.
A CSS perspective transform on the finished icon thins the far edge and
can leave jagged thumbnail outlines. Compare identical anchors at zero and
both extremes of skew with a one CSS pixel minimum light rim. Checked in
Chromium and Playwright WebKit at 28, 36, 44 and 160 px.

## Avatar crop gestures

Check at 2× with room to move in both axes. Drag or use two-finger scroll
to pan. Pinch, mouse wheel and scrolling over the zoom dial adjust scale.
Two quick drags must preserve zoom. Only two nearby taps reset the crop.

## Saved avatar geometry

When Nakata is configured, saving an avatar sends the final 256px JPEG to
its private landmarks endpoint with a three-second deadline. No board
credentials, account identifiers or original URLs are forwarded. The JPEG
and geometry are replaced in one upsert. A fitted result keeps the model
ID, two eye centres, 28 normalized points and their heatmap peaks. A rejected
crop stores only the model and `unsupported`. A disabled or unreachable
worker leaves SQL NULL so saving still works and backfill can retry.

Only the owner's account metadata and export include geometry. Public
avatar URLs still serve just the JPEG. The existing IndexedDB identity
cache keeps the geometry with the avatar URL. Private session and Try mask
default to Flexible + Lids. Project the shell locally and adjust each aperture
in shell coordinates, backing off when a previously visible lid point would
be lost. Fall back to Pose for insufficient cues and the fixed disguise
for an unavailable image or unusable eye pair.

Sample the already loaded JPEG outside the rim for contrast. Keep Midnight
when canvas sampling fails. Use the curved hard shadow, near-side sparkle
and enlarged openings. Gloss follows the lighting preference. A 340ms tilt and settle
precedes the 450ms quarter-turn glint. Both use a shared activation time
across navigation surfaces. Opening a menu
or restoring a private tab must not restart it. Respect reduced motion.
Check Shift+M, account toggles, the expanded mobile sheet and 36px Home
with a fitted image, unsupported crop and monogram. Chromium checks used a
simulated account and touch viewport, not a physical phone.

Switching modes must never request inference. Check a fresh
session, a cached identity with the API unreachable, replacement, deletion
and a guest avatar.

[Backfill](../../experiments/nakata/README.md#existing-avatars) reads saved
JPEGs in batches of 16. Inference is sequential with no open database
transaction. The update checks both owner and token to discard superseded
results and leaves the JPEG, public URL and save timestamp untouched.
