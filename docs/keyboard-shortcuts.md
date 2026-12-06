# Keyboard shortcuts

Proposal, 2026-12-06. Tanaka follows Danbooru's keys
([danbooru.donmai.us/static/keyboard_shortcuts](https://danbooru.donmai.us/static/keyboard_shortcuts))
wherever Tanaka has the same action, so board users can rely on the habits
they already have. Tanaka-only actions take keys Danbooru leaves free. The
**Status** column says whether the action exists today (*exists*), exists
without a key (*new key*), or belongs to a feature that is not built yet
(*planned*, see [Functional inventory](feature-inventory.md)).

## Rules

- Shortcuts never fire while focus is in an `input`, `select`, `textarea` or
  contenteditable element, during IME composition, or with ctrl, ⌘ or alt
  held, except for the combinations listed below. Esc and ctrl/⌘+Enter are
  the only global keys handled inside fields. The search field and its tag
  list have their own keys (see Search field).
- Letters are matched by `event.key`, case-insensitively, so they follow the
  label on the key in any layout. Digits, brackets and `-`/`=` are matched by
  `event.code` (`Digit1`, `BracketLeft`, `Minus`, `Equal`), because the Czech
  layout puts `ěščřžýáíé` on the digit row and `ú )` on the brackets.
- `g` starts a sequence. The next key within 1.5 s completes it; any other key
  or the timeout cancels it. A small hint (“g …”) shows while it waits. `g`
  has no action of its own, unlike Danbooru, where it also adds a post to a
  favorite group.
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
| `?` | Keyboard shortcut sheet | same | new |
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
needed, and update `?page=` as scrolling already does.

| Key | Action | Danbooru | Status |
| --- | --- | --- | --- |
| `a` / `d` | Previous / next page | same | new |
| `←` `→` `↑` `↓` | With a tile focused: move focus to the nearest tile. Without: `←`/`→` page like `a`/`d` | — | exists (tile focus) |
| `Tab` / shift+`Tab` | Next / previous tile in reading order | — | exists |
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
when the host lacks them, the image goes through the Tanaka server, and a guest
gets the link copied instead, with a note saying so. A short toast confirms
the copy. Videos copy their link.

## Search field

In the field:

| Key | Action | Status |
| --- | --- | --- |
| `↑` / `↓` | Move through suggestions | exists |
| `↓` (desktop) / `↑` (phone dock) | With the field empty and no suggestions open: focus the added tag nearest the field. The arrow points toward the list: below the field on desktop, above it in the phone's search dock | new |
| `Enter` | Add the highlighted suggestion, or run the search | exists |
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
| shift+`d` | Pins popout: unpin the focused pin | new key |

## Shortcut sheet (`?`)

A sheet generated from the registry lists the shortcuts of the current
context first, then Global and Go to. Help links to it, and the account
popout gets a **Keyboard shortcuts** entry. On a touch-only device the sheet
is not offered; an iPad with a keyboard gets the same keys as desktop.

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
- Keyboard, mouse and touch paths stay equivalent, and the mobile pill's
  search and gallery return paths still show one set of controls.
