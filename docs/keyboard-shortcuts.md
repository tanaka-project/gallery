# Keyboard shortcuts

Implemented 2026-12-06 (`client/src/modules/shortcuts.ts`), apart from the
rows marked *planned*, which wait for their features. Tanaka follows Danbooru's keys
([danbooru.donmai.us/static/keyboard_shortcuts](https://danbooru.donmai.us/static/keyboard_shortcuts))
wherever Tanaka has the same action, so board users can rely on the habits
they already have. Tanaka-only actions take keys Danbooru leaves free. The
**Status** column records how each row started: an action that already had a
key (*exists*), an action that got its first key (*new key*), a new action
(*new*), or one for a feature that is not built yet (*planned*, see
[Functional inventory](feature-inventory.md)). Implementation notes and
verification are in the [technical notes](technical/navigation.md#keyboard-shortcuts-and-focus).

## Customization

Preferences → Controls → Keyboard opens the editor at
`/profile/preferences#controls/keyboard`. The tables below give defaults.
Click a key to replace or remove it, or use + for an alternative. Enter
confirms and Esc cancels recording. Use the keyboard button in the search
field to find assignments by pressing a shortcut. Modified filters the
list to changes on this device. Reset one row, a whole group or all
assignments. A reset that would steal a key reports which action to
reassign first.

The editor reserves basic form interactions, Escape, Tab, directional grid
navigation, vertical image panning and the numbered pin and album commands.
It checks both complete bindings and sequence prefixes. Grids and posts can
share keys. Search, pins and global commands can overlap other contexts.
A browser or OS can intercept a combination before the page receives it.

## Rules

- Shortcuts never fire while focus is in an `input`, `select`, `textarea` or
  contenteditable element, during IME composition, or with ctrl, ⌘ or alt
  held, except for the combinations listed below. Esc and ctrl/⌘+Enter are
  the only global keys handled inside fields. The search field and its tag
  list have their own keys (see Search field).
- Letters are matched by `event.key`, case-insensitively, so they follow the
  label on the key in any layout. Digits, brackets and `-`/`=` are matched by
  `event.code` (`Digit1`, `BracketLeft`, `Minus`, `Equal`), because the Czech
  layout puts `ěščřžýáíé` on the digit row and `ú )` on the brackets. When a
  virtual keyboard or automation sends no `code`, the key stands in.
- `g` starts a sequence and waits for the next key. A fast `g p` completes
  silently; after 400 ms the hint shows the available second keys when hints
  are enabled. The timeout is 900, 1800 (default) or 4000 ms from the
  first stroke. Esc or a pointer press cancels it. Any unbound key cancels it.
  `g` has no action of its own, unlike Danbooru, where it also adds a post to
  a favorite group.
- An action that needs an account opens Sign in with a return path when a guest
  uses it, like the matching button.
- Every key has a visible control that does the same thing. Controls carry
  `aria-keyshortcuts` and show the key in their `title`.
- One registry (`client/src/modules/shortcuts.ts`) holds every binding with
  its context, so the `?` sheet and the titles are generated from it.

## Global

| Key | Action | Danbooru | Status |
| --- | --- | --- | --- |
| `q` | Focus the tag field: opens Search on desktop and the search sheet on a phone | same | new key (the header already focuses the field when Search opens) |
| `w` / `s` | Scroll up / down | same | new |
| `a` / `←` | Previous: page in a grid, post in the viewer | same | new |
| `d` / `→` | Next: page in a grid, post in the viewer | same | new |
| `b` | Show blurred ratings until pressed again (does not change the saved Off/Blur/On choice) | toggle blacklist | new |
| ctrl/⌘+`K` | Command palette | — | new |
| `?` | Keyboard shortcuts (the palette's reference view) | same | new |
| `Esc` | Close the open panel, popout or sheet; otherwise the context's back step | — | exists |
| ctrl/⌘+`Enter` | Submit the form in focus | same | new |

## Go to (`g` then …)

| Keys | Destination | Danbooru | Status |
| --- | --- | --- | --- |
| `g` `p` | Posts (last gallery query) | Posts | new |
| `g` `r` | Recents | — | new |
| `g` `f` | Favorites | Forum | new |
| `g` `a` | Albums | Artists | new |
| `g` `l` | Pools | Pools | planned (placeholder page) |
| `g` `m` | Account: desktop popout, Home sheet on a phone | My Account | new |
| `g` `s` | Preferences | — | new |
| `g` `1`…`9` | Run pinned search *N* | — | new |

Albums take `g a` because Tanaka has no artist index; artists open from a
post's tags. Favorites take `g f` because Tanaka has no forum.

## Grids: posts, Recents, Favorites, albums, pools

The gallery scrolls continuously in pages of 30. `a`/`d` jump to the first
post of the previous or next page, loading it (or the earlier pages) when
needed. Grids without pages (Favorites, albums, Recents) move a screen at a
time.

| Key | Action | Danbooru | Status |
| --- | --- | --- | --- |
| `a` / `d` | Previous / next page | same | new |
| `←` `→` `↑` `↓` | With a tile focused: move focus to the nearest tile. With nothing focused: focus the grid's current tile (see Focus and Tab order) | — | exists (tile focus) / new |
| `Home` / `End` | First / last loaded post | — | new |
| `PageUp` / `PageDown` | The tile one screen up / down | — | new |
| `Tab` / shift+`Tab` | Leave the grid (the whole grid is one Tab stop) | — | changed (today Tab walks every tile) |
| `Enter` | Open the focused post | — | exists |
| `r` | Random post from the current query and board | Random post | new |
| `-` / `=` | More / fewer columns (smaller / larger previews) | — | new key (slider, pinch, ctrl+wheel) |
| `[` / `]` | Previous / next board, with All boards after the last one | — | new |
| `1`…`9` | Run pinned search *N* (posts gallery only) | Switch tag script | new |
| `p` | Pin or unpin the current search (posts gallery) | — | new key |
| `f` / shift+`f` | Favorite / unfavorite the focused tile | (post only) | new |
| shift+`d` | Recents: remove the focused entry from history | Delete | planned (no history delete endpoint) |
| alt+`←` / alt+`→` | Album: move the focused post earlier / later | — | planned (manual ordering) |
| `e` | Album: rename | Edit pool / favorite group | planned |
| shift+`d` | Album: delete, after confirmation | Delete pool / favorite group | planned |
| `l` | Album: copy the share link, creating it when there is none | — | new key |

## Post viewer

`a`/`d` and `←`/`→` move through the grid that opened the post
(`galleryHandoff.returnTo`): search results, Recents, Favorites, an album or a
pool. The kept-alive grid supplies the neighbours and loads its next page at
the end, and the return to the grid lands on the last post viewed. A post
opened from a link has no neighbours, so these keys do nothing there.

| Key | Action | Danbooru | Status |
| --- | --- | --- | --- |
| `a` / `d` | Previous / next post (resets zoom) | same | new |
| `←` `→` | Previous / next post; pan when zoomed | same | new |
| `↑` `↓` | Pan when zoomed; otherwise scroll (phone: toward the details) | — | new |
| `f` | Favorite (no change if already favorited) | same | new key |
| shift+`f` | Unfavorite | same | new key |
| `p` | Add to album: opens the album picker | Add to pool | new key |
| `1`…`9` | Add to album *N* in the picker's order | Add to favorite group #N | new |
| shift+`p` | Remove from the album the post was opened from | — | new key |
| `z` | Toggle fit ↔ 1:1 | Fit ↔ full size | new key |
| `v` | Toggle sample ↔ original file | Sample ↔ original | new key |
| `=` / `-` | Zoom in / out one dial step around the centre | — | new key (wheel, pinch, dial) |
| `0` | Fit | — | new key (Fit button) |
| `i` | Phone: scroll to the information; desktop: focus the information column | — | new key |
| `t` | Focus the first tag (Tab moves on, Enter searches it) | — | new |
| `l` | Share / copy the post link | — | new key |
| ctrl/⌘+`C` | With no text selected: copy the image to the clipboard. With a selection, the browser copies the text as usual | — | new |
| `o` | Open the image's original source (the post's `source` URL) in a new tab | — | new key (source link) |
| shift+`o` | Open the post on its board in a new tab | Approve post | new |
| `c` | Comments: jump to the post's comments, and with an account to a new comment | Add commentary | planned (comments) |
| shift+`a` / shift+`d` | Previous / next post in the post's pool | Pool navigation bar | planned (pools) |
| `Esc` | Fit when zoomed → (phone) back to the image → back to the grid | — | exists |

`c` is kept for comments, whether Tanaka only reads them or lets users write
them too, so the link moves to `l`. Danbooru's `e` (edit tags) and `n` (note)
have no Tanaka counterpart and stay unassigned, so they can take those
meanings if board editing ever arrives. Danbooru's shift+`o` approves a post,
a moderator action Tanaka will not have, so here it opens the post on its
board.

Copying the image writes a PNG `ClipboardItem` (the only image type every
browser accepts): the sample or the loaded original is drawn to a canvas and
encoded. Drawing a cross-origin image needs the media host's CORS headers;
the post view already learns whether the board sends them when it samples
the preview for the stage's glow. Without them, or for a video, the post's
link is copied instead, with a note saying so. A short toast confirms the
copy. (A Tanaka server image proxy would lift this limit; it is not built,
because it would relay arbitrary board media.)

## Search field

In the field:

| Key | Action | Status |
| --- | --- | --- |
| `↑` / `↓` | Move through suggestions | exists |
| `↓` (desktop) / `↑` (phone dock) | With the field empty and no suggestions open: focus the added tag nearest the field. The arrow points toward the list: below the field on desktop, above it in the phone's search dock | new |
| `↑` (desktop) | From an empty field, recall recent searches newest first. After recall, ↓ steps toward the empty field and Escape clears the recall. Available when signed in | new |
| `Enter` | Add the highlighted tag suggestion, add tags from the highlighted recent search, or run the search | exists |
| `Esc` | Close suggestions; then leave the field; then close Search | exists (first step) |
| ctrl/⌘+`Enter` | Run the search with the current criteria | new |

In the list of added tags (`.search-terms`), each tag is one focusable row
with a roving tabindex. These keys belong to the list, so the global `e` and
arrow keys do not fire there:

| Key | Action | Status |
| --- | --- | --- |
| `↓` / `↑` | Move through the tags as they appear on screen; the arrow back toward the field from the tag next to it returns to the field | new |
| `Delete` / `Backspace` | Remove the tag; focus moves to the next tag, or to the field when none is left | new key (remove button) |
| `e` | Toggle exclusion (`tag` ↔ `-tag`) | new key (Exclude / Include in the tag's menu) |
| `Enter` | Edit: the tag returns to the field as text (with its `-` when excluded), and on Enter it goes back to the same place in the list | new |
| `Esc` | Back to the field | new |

## Preferences and pins

| Key | Action | Status |
| --- | --- | --- |
| alt+`↑` / alt+`↓` | Move the focused board up / down | planned (board reordering) |
| shift+`d` | Pins popout: unpin the focused pin | new (the gallery's Pin button is its visible counterpart) |

## Focus and Tab order

### Today

Every tile is a link in the Tab order, and the tile's keydown handler takes
Tab to move to the next tile in reading order. A keyboard user reaches the
first tile only after the header and the gallery controls, and then cannot
Tab out of the grid until the end of the loaded results, which keep growing.
Shift+Tab is held the same way. The grid is effectively a keyboard trap
(WCAG 2.1.2), and nothing but Tab leads into it.

### Principles

- **One Tab stop per composite control.** The grid, the added tags in Search
  and the board list in Preferences each take a single Tab stop with a roving
  `tabindex` (`0` on the current item, `-1` on the rest). Arrows move inside;
  Tab moves on. Plain lists of links (navigation, post tags) stay ordinary
  Tab stops.
- **Every page is reachable in a few keys.** A skip link and the grid's arrow
  entry put the main content one or two keys away.
- **Focus follows the user's place.** After opening, closing or navigating,
  focus lands where the user expects to continue, and returning restores it.
- **Focus is always visible.** A `:focus-visible` ring on every focusable
  element; on tiles it combines with the hover lift. Focused elements scroll
  clear of the fixed desktop header with `scroll-margin-top` instead of the
  manual offsets in `moveFocus`.
- **Mouse and touch do not show rings.** The roving index still follows a
  click, so a later Tab or arrow continues from the tile last opened.

### Getting into the content

- **Skip link.** The first Tab stop on every page is “Skip to content”,
  hidden until focused. It focuses the page's `h1` (`tabindex="-1"`); in a grid
  page it focuses the grid's current tile.
- **Arrows with nothing focused.** In a grid page, `←` `→` `↑` `↓` with focus on
  the body (nothing focused, or focus left behind by a mouse click) focus the
  grid's current tile. This is the quick answer to “how do I get into the
  grid”. `a`/`d` keep paging.
- **Current tile.** The roving tile is the last focused or opened one while it
  is on screen; otherwise the first post in reading order at the top of the
  visible grid, the same anchor the column slider uses.
- **Search.** `q` focuses the tag field. Enter adds tags and runs the search
  and keeps focus in the field, for refining. ctrl/⌘+Enter runs it and moves
  focus to the first result. Esc closes the panel and returns focus to the
  control that opened it (the existing `restoreFocus`); when `q` opened it,
  focus returns to where it was before `q`.
- **Route changes.** A navigation by keyboard (Go to, Enter on a link,
  history keys) focuses the new page's `h1`, and a polite live region reads
  the page title. Grids are then one arrow key away.

### Tab order by page

Desktop gallery: skip link → header (pins, Search, page navigation, account)
→ gallery layout button → Load earlier results → **grid** (one stop) → loading,
error or Try again → end of page.

Gallery settings panel, opened: board → exclude toggle → tag field → **added
tags** (one stop) → criteria (sort, size, ratings) → appearance → Pin search.
On a phone the panel is a popout: Esc closes it and returns focus to the
layout button. *Open:* Tab past its last control should close it too.

Post viewer: skip link → header → **stage** (`tabindex="0"`; when zoomed, the
arrows pan it) → Fit (while shown) → information: zoom, Share, Add to Album,
Favorite, source → tags (ordinary links, grouped by category; `t` jumps to
them).

Popouts and pickers (pins, account, album picker): opening focuses the first
item and Esc closes and returns focus to the trigger (done for the album
picker). *Open:* arrows through the items and Tab out closing them. The mobile sheets keep everything behind
them `inert` while open, as the pill already does.

### Grid semantics

- The grid is a `role="list"` of `listitem`s, each holding the tile's link,
  with `aria-setsize` (the loaded count, or `-1` while more can load) and
  `aria-posinset`, so a screen reader says “post 12 of 30”. The page's own
  status line announces loading. *Open:* `aria-busy` on the grid.
- The tile link's name stays short (“Open post #123”); the rating, size and the
  first tags of the artist and character categories follow in
  `aria-describedby`, read after a pause.
- The focused tile stays rendered when it scrolls out of the virtualized
  window (the existing `retained` tile), so focus is never lost to recycling.
  `d` past the last loaded page loads it and moves there when it arrives.
  When Load more had focus while posts loaded, focus goes on to the first new
  post.

### Viewer and the return

- Opening a post by keyboard focuses the stage (exists). Opening by mouse
  leaves focus on the body, and the post keys still work.
- `a`/`d` keep focus where it is (usually the stage) and the live region reads
  the new post: “Post #123, 13 of 30”.
- Every return to the grid (Esc, the back button, browser back, the pill)
  sets the grid's roving tile to the last post viewed, including posts reached
  with `a`/`d`, and focuses it when the viewer was used by keyboard (extending
  today's `fromKeyboard` handoff). The grid scrolls that tile into view before
  the tile morph runs.

## Command palette, Go to hint and shortcut sheet

One component, generated from the shortcut registry, has three entry points.
Each shows the same rows with the same key labels, so every use of it teaches
the keys.

### ctrl/⌘+`K`: the palette

A modal `<dialog>` with a search field over a grouped list. Typing filters
every group at once (fuzzy match on the label and its aliases). With an empty
field it shows the current context's actions and the recent items.

Groups, in this order:

1. **Actions here.** The current context's actions: on a post Favorite, Add to
   album, Copy image, Open source…; in a grid Pin search, Random post…
2. **Search.** When the text looks like tags, the first row is “Search
   *blue sky* on Danbooru”, with the board's tag suggestions under it, so the
   palette also serves as a quick search from any page. Recent searches follow.
3. **Pinned searches,** with their `g 1`…`g 9` keys.
4. **Go to.** The pages of `g …`.
5. **Albums.** Open an album; on a post also “Add to *album*” and “Remove
   from *album*”.
6. **Boards.** Switch the gallery to a board, or All boards.
7. **Appearance and settings.** Columns, square or original previews, rating
   blur, Preferences sections (add a board, connect an account).

Each row shows its key on the right (`f`, `g a`, ⌘C), using ⌘ on Apple
platforms and Ctrl elsewhere. A row that needs an account goes to Sign in
for a guest. Rows for missing features (pools, comments) appear only once the
feature exists.

Keys: `↑`/`↓` move, `Enter` runs, ctrl/⌘+`Enter` runs a search row and
focuses the first result, `Esc` clears the text, then closes and returns focus
to where it was. The field is a `combobox` controlling a `listbox` through
`aria-activedescendant`, groups are labelled `group`s, and a live region says
how many rows match. ctrl/⌘+`K` replaces the browser's own binding (web search
in Firefox and Chrome on Windows and Linux) only while Tanaka has focus, as
other web apps do.

The palette is offered on desktop and on a tablet with a keyboard. Phones keep
the pill and the search sheet; the palette adds no second set of controls
there.

### `g`: the Go to hint

After a 400 ms pause, a small panel above the bottom edge lists the Go to keys
in two columns (`p` Posts, `r` Recents, `f` Favorites, `a` Albums, `m`
Account, `s` Preferences, `1`…`9` the pinned searches by name). It is the Go
to group of the palette laid out as a key map, in the style of which-key: it
takes no focus and has no field, because every letter is already a
destination. Pressing a listed key goes there; `Esc` or a click closes it;
`Space` or ctrl/⌘+`K` opens the full palette instead. The panel is
`aria-live="polite"`, so a screen reader hears “Go to: press a key” once,
without reading the whole list each time.

### `?`: the shortcut sheet

The palette in its reference view: every shortcut, grouped by context with
the current one first, then Global and Go to. Typing filters it (“zoom”,
“album”). `Enter` on a row runs it when it applies here. Help and the account
popout link to it, and the account popout also lists **Commands ctrl/⌘K**.
On a touch-only device neither is offered.

### Look

The palette and the hint use the popout surface of the agreed design system
(glass, radius, type scale) and the existing icons; key labels are small
outlined keycaps in the secondary text color.

## Verification to do when implemented

- Each key with a US and a Czech layout, including digits and brackets.
- Keys ignored in every field and during IME composition; Esc and
  ctrl/⌘+Enter still work there.
- `a`/`d` across a page boundary in the gallery, at the end of loaded results
  in the viewer, and back to the grid afterwards with the tile morph.
- ctrl/⌘+C copies the image in Chrome, Safari and Firefox, for a board with
  and without CORS on its media, and still copies selected text.
- The tag list: ↓ from the empty field, removing the last tag, toggling
  exclusion and editing a tag in place, with a screen reader announcing each.
- Tab order of each page as listed in Focus and Tab order, with no keyboard
  trap; the skip link; arrows entering the grid with nothing focused.
- VoiceOver on macOS and iPhone and NVDA on Windows: position in the grid,
  live announcements, focus surviving virtualization and page loads, and
  swiping past the rendered tiles on iPhone.
- The palette with a screen reader (row count, active row, groups) and
  ctrl/⌘+K in Chrome, Safari and Firefox on macOS and Windows.
- The Go to hint: silent for a fast `g p`, open after a pause, Space
  switching to the palette.
- Keyboard, mouse and touch paths stay equivalent, and the mobile pill's
  search and gallery return paths still show one set of controls.
