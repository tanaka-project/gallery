# Keyboard shortcuts

Press `?` for the shortcut sheet or Ctrl/⌘+K for the command palette with
default bindings. The [shortcut catalog](../client/src/modules/shortcuts.ts)
owns defaults, contexts and labels. Use effective bindings in the sheet,
palette, sequence hints, control titles and `aria-keyshortcuts`. Give each
action a visible control and the same sign-in and return path as its shortcut.

## Customization

Open Preferences → Controls → Keyboard at
`/profile/preferences#controls/keyboard`. Select a key to replace or remove
it, or use + for an alternative. Enter confirms and Esc cancels recording.
Use the keyboard button in the search field to look up a key. Modified
shows changes on this device. Removing every key unbinds the action.
Reset restores defaults for one action, a group or the entire catalog.

The [editor](../client/src/components/shortcutEditor.vue) checks both exact
matches and sequence prefixes. A reset that would steal a binding should
identify the conflict. Grids and posts can reuse a key because they are
mutually exclusive. Albums contain grids. Search and pins can overlap
either context. Keep the editor usable when dispatch is disabled.

Preserve Tab traversal, Escape, form submission, directional grid movement,
Home/End, Page Up/Down, vertical image panning and numbered pin and album
commands. Search editing keys are fixed except for the tag polarity toggle.

## Choosing defaults

Follow Danbooru conventions for shared actions. In the viewer, keep `c`
available for comments and use `l` for the link. Leave `e` and `n` available
for possible tag editing and notes. Shift+O opens the board because Tanaka
does not offer moderation. These are choices for defaults, separate from
the editor's locked commands.

Match letters by `event.key` and digits, brackets, minus and equals by
physical `event.code` so Czech layouts still work. Fall back to the key
when a virtual keyboard omits the code. Respect native text selection,
editing, IME composition, dead keys and unassigned modifiers. Preserve
Space and Enter activation on focused controls. The browser or OS can
intercept combinations before dispatch.

Go to sequences name their destination: `g g` opens the gallery (the last
search, or the home feed) and `g p` opens pools. A quick sequence such as
`g p` should finish silently. With hints enabled,
show the available continuations after 400 ms without taking focus: after
`g`, the pinned searches as one column numbered 1–9 from the top (they load late, so the menu
below stays put), then each destination with the menu's own icon and its key
in one centred row, or in even centred rows when the width runs out, and a
note that Space opens all commands.
Announce the hint once. Esc, a pointer press, an unmatched key or timeout
ends the sequence. Space or the palette shortcut opens the full palette.

## Focus and accessibility

- Make Skip to content the first Tab stop. Target the current grid tile
  or page heading. Announce keyboard route changes politely.
- Give composite controls like the grid, added tags and board list one
  Tab stop each. Move within them with arrows and a roving `tabindex`.
  Keep ordinary navigation and post tag links individually reachable.
- Keep keyboard focus visible and clear of fixed headers. Pointer use
  updates the current item without forcing a keyboard focus ring.
- From the page body, arrows enter the grid at the current tile. Retain
  the focused tile across virtualization. Announce loading and move to
  the requested tile when another page arrives. Expose list position and
  size, using an unknown size while more can load. Give links short names
  and put rating, dimensions and descriptive tags in `aria-describedby`.
- Keyboard entry to a post focuses the stage. Preserve focus and announce
  the new post and position when stepping. On return, scroll the last
  viewed tile into place before the transition and restore keyboard focus.
- In Search, Enter keeps focus for refinement. Ctrl/⌘+Enter moves to
  results. Esc restores the opener or the place where search began.
- Focus the first appropriate control in a picker. Esc returns to its
  trigger. Keep the background inert behind modal sheets. In the palette,
  announce the active row, group and result count as filtering changes.

## Regression checks

- Try US and Czech layouts, an IME, editable fields, disabled shortcuts,
  reassignment, prefix conflicts and resets. Check both fast and delayed
  sequences and ensure the palette works in Chrome, Safari and Firefox.
- Tab through the header, settings, grid, viewer and popouts. Check that
  leaving a nonmodal popout works and that focus survives loading. Test
  tag editing, exclusion and deletion from the desktop and phone dock.
- Step across a page boundary with `a`/`d`. Return through Esc, browser
  history and the mobile pill. Check focus, scroll and one set of controls.
- Try Ctrl/⌘+C with selected text, a CORS-enabled image, a restricted
  image and a video. Check that link fallback explains what was copied.
- With VoiceOver on macOS and iPhone and NVDA on Windows, check grid
  position, live announcements, palette filtering and navigation beyond
  the rendered tiles. Check keyboard, touch and mouse paths separately.

See [navigation notes](technical/navigation.md#keyboard-shortcuts-and-focus)
for implementation constraints and outstanding device checks.
