# Viewer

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
