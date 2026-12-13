# Controls review (2026-12-12)

Decisions from walking through `/kitchen/controls` together, group by group.
Ids (B1, I8, S7...) refer to the specimens on that page. These are the
agreed direction; implementation follows after the review. They become a
binding design system document.

## How binding

The design system document has three levels, so it stays strict where
consistency matters and leaves room for layouts that are one of a kind.

- **Rules** (must). Tokens, states, focus, the control core, sizes, the
  spacing scale, typography roles, and the two touching rules below. Code
  that breaks one is a bug.
- **Defaults** (should). Which control fits which job, field shape, glass,
  chips. A component may deviate when its layout needs it, and says why in
  a comment beside the deviation.
- **Exceptions** (named). Places that are deliberately unique (the search
  field's light pill, the mode pill on the gradient, the rating picker, the
  stage) are listed by name with their reason, so a new exception is a
  decision, not an accident.

## Cross-cutting

1. **Focus.** One look everywhere: a plain 2px outline in primary-light at
   offset 2px. No box-shadow ring and no glow. Rows inside scrolling lists
   (palette, suggestions, list rows) draw it inset (offset −2px) so it is not
   clipped, and so do tiles in a grid without gaps (the mobile gallery).
   Fields lose the double focus (border colour plus outline).
2. **Hover and pointer light.** One lighting system for every control: the
   hover layer, spotlight, touch ripple and press. Quiet buttons that read as
   text (Reply, Delete, Show less, Show earlier, the comment fold, the
   resolution button, Unblurred, the preview quality line) join it and get a
   shape that lights on hover. Text links that navigate (inline links,
   Original file, the facts source, the board link, Offline settings) keep no
   shape and only underline on hover, the same everywhere. The line is
   "a button does something, a link goes somewhere".
3. **On and selected.** Keep two meanings. One of several (radio, tab,
   current) is lit with the sunset, with the sliding thumb in a group. A
   single toggle (aria-pressed) is the wine tint, and the sunset on glass.
   Outliers move to the right ARIA: `.is-on` (G2, tag tools) and the search
   exclude become aria-pressed toggles; the panel chips (S7) become a
   radiogroup with the sunset. (The viewer preview, G3, is being replaced
   by real viewer blocks on the viewer-block-editor branch, so it is out.)
4. **Spacing.** A fixed scale from the existing tokens. `--space-1` (0.25rem)
   inside a wrapper: between segments, a pill's or track's padding around its
   buttons (radii stay concentric), and between icon buttons in a cluster
   (post navigation, tag tools, wiki footer). Buttons that would touch
   (move up and down, previous and next) merge into one pill, a button
   group, so the spotlight reads as one shape across them.
   **Rule: two round highlights never touch.** Quiet icon buttons may sit
   tight for good spacing, but then they form one group with a single
   shared pill; being quiet, it has no fill and shows only through hover
   and the spotlight, as one shape. Filled buttons (tonal, glass) are always
   spaced by the scale.
   **Rule: different kinds of control side by side always keep a gap from
   the scale**, such as an icon button beside a text button (Preferences
   beside Sign in for a guest) or a filled control beside a quiet one.
   `--space-2` (0.5rem) between neighbouring controls in a row (text buttons,
   chips, dialog actions, Try again under a notice). `--space-3` (0.75rem)
   between a control and the text or label beside it, and between rows of
   controls. `--space-5` (1.5rem) between groups.
5. **Control sizes.** l 2.75, m 2.25, s 1.85 and a new xs (about 1.35rem)
   for buttons inside a chip or a line of text (reply cancel, tag tools).
   Every control snaps to one of them: palette rows 2.4, key buttons 2.1,
   order rows 2.85 and the search field's 2rem minimum go. Small sizes keep a
   44px hit area through `::before`. The size classes are renamed after the
   tokens: `.button-small` becomes `.button-m`, `.button-tiny` becomes
   `.button-s`, and `.button-xs` is new (the same for segmented and chips).
6. **Glyphs in controls.** A ratio to the control's font size (about 1.25em)
   instead of fixed sizes, and components stop overriding it. Icon-only
   buttons keep their size class's font size so the glyph follows. Tile
   actions get their own, larger ratio. The hand-drawn icons stay as drawn.
7. **Field shape.** Every field takes the comment field's rule: its radius is
   half its single-line height, so one line is a pill and a field that grows
   becomes a rounded rectangle with the same radius, where a round button in
   the corner stays concentric. This covers inputs, selects, textareas, the
   search field (now 30px), the palette and the shortcut search. The field
   text is 1rem (today reset.css shrinks it to the label's 0.8rem).
8. **Selects and disclosures.** Every select looks like a trigger: a tonal
   pill with the chevron and the core hover and light, since it picks rather
   than takes typing. One chevron for every trigger, select and disclosure:
   the same icon at 1em, turned with `rotate` over `--dur-glide`. `<details>` loses
   the native marker; its summary gets the chevron and a control shape (2).
9. **Destructive actions.** Every action that removes or revokes something
   for good is `button-danger` quiet (Revoke, Remove, Delete, Remove board,
   Remove saved images, viewer Reset). The button that confirms it, in a
   dialog or as a second click such as "Delete it", is danger with a fill,
   the strongest in its row.

## Groups

10. **Mode pill (M1–M3).** Round `-l` icon buttons on desktop and mobile,
    Back included. The open mode is marked with ARIA (not
    `.mode-toggle-active`), so the core draws it with the white inverted
    thumb of `.on-gradient` and the spotlight leaves it alone. Mobile gets the
    same open state.
11. **Rating picker (S8).** Stays as it is, built on the core: the pill's
    buttons get the spilling spotlight (2). The divider before the chevron
    hides while the chevron is hovered, so it does not cut the hover fill.
12. **A multi-state switch.** The rating picker's expanded Off/Blur/On
    control (compact icons, the selected one widens into a pill that reveals
    its label) becomes a universal component, working name `StateSwitch`.
    It is Tanaka's riff on a switch that can hold more than two states, a
    different control from the segmented selector. It also fits the
    Original/Square preview choice.
    Rule: the switch is for the state of one thing where every option has an
    icon (Original/Square, Off/Blur/On, Details on hover, and the On/Off
    settings through PreferenceChoice, which get On and Off icons). The
    segmented selector stays for choosing between views or sections with
    text labels (Tags/Criteria/Sorting, settings tabs, control types).
13. **Navigation links (N1–N4).** The shape follows the context (a bar is a
    pill, the mobile sheet has tiles, a link in a list has the row's shape),
    but the current place shows the same way everywhere: the sun. In a
    vertical list it sits at the start of the row. The text stays
    neutral-light; primary-light for the current link goes. SettingLink sets
    `--_fill` instead of `background` so it keeps the ripple.
14. **Rows (L1–L4).** One row for every list, built on core `.list-row`:
    hover layer, spotlight, press without scale, size m, a radius concentric
    with its list. Palette rows, suggestions and artist links move onto it.
    The keyboard's active option in a listbox gets the hover layer through
    the core `[role=option][aria-selected]` rule, so mouse and keyboard look
    the same. Focus is the inset outline (1). No dividers anywhere: rows are
    separated by space and hover only; the inset rules in `.list` and the
    border-top lines in the settings lists go.
15. **Checkbox and radio, both custom** (prototypes P1 and P3, built through
    the label trick on real inputs). A checkbox stays where it suits better
    than a switch. It is round (about 1.35rem), on the track fill, and when
    checked fills with the sunset and draws a tick. Radios are always stacked,
    one option per row with room for a description: horizontal choices use
    the segmented selector. They share one vertical pill track at the start
    of the rows, and choosing slides a sunset ball to that row, like an
    analogue stick or a vertical segmented control. Rows are core rows (14);
    the track and ball sit above the rows' spotlight, which passes under
    them.
16. **Slider: a custom `role=slider` component** (prototype Q3), because
    native ranges cannot be styled alike across browsers. The track is the
    radio track laid flat (1.35rem pill, track fill). There is no visible
    thumb: a sunset fill grows from the start to the value, with a round end,
    and at the minimum it is the radio's ball. Optional step dots sit on the
    centre line inside the track, lighter under the fill; the dot at the
    value stays visible, white and a little larger (1.6×). Dragging follows
    the pointer smoothly with a gentle pull toward the nearest step, and on
    release a spring settles it on that step; keys (arrows, Page, Home, End)
    step with the same spring. Disabled is opacity 0.45. Focus is the
    outline (1). Reduced motion snaps without the spring.
17. **Keycaps (K1, K2).** `kbd` gets three sizes from the scale: inline
    (1.5em of its text, as today), s (1.85rem) in lists such as the shortcut
    editor, and l (2.75rem) in the key-capture field. No more hard-coded
    sizes or 0.68rem text. A button that holds keys (the editor's bindings)
    is a core size-s button with light and hover; the cap itself stays an
    inert label.
18. **Search field (I8, F5).** Stays the one light surface: a neutral-light
    pill, the main input of the app. Its colours move to tokens (no #893637).
    The buttons inside become core quiet `-l` icon buttons with an inverted
    set of layers, dark on light, as `.on-gradient` does light on the
    gradient, and a darker spotlight. Focus stays the primary-light outline.
19. **Glass.** Every control that floats over scrolling content or a picture
    is glass, and nothing else is: the header (the guest's account button
    becomes a glass chip too), floating buttons, controls over the grid,
    popouts. One glass fill: the facts pill loses its own `compl/45%`.
20. **Chips.** A chip is a token: a filter, a label, a quick suggestion, or a
    filter toggle such as Modified. Never one of several. The sort options
    become stacked radios with the track (15); the viewer's panel chips (S7)
    become a segmented selector (this refines 3).

## Typography

21. **Type roles.** One family, Sora. Nine roles replace the 36 font sizes
    in use today. Every text takes a role; a size outside them is a named
    exception.

    | Role | Size / weight | Use |
    |---|---|---|
    | display | clamp(2rem, 8vw, 2.6rem) / 800, −0.01em | page titles |
    | title | 1.5rem / 800 | page sections, dialog titles |
    | heading | 1.1rem / 700 | cards, popouts, setting groups |
    | body | 0.9rem / 400 | prose, comments, wiki, descriptions |
    | control-l | 0.9rem / 700 | size-l controls, row titles |
    | control-m | 0.8rem / 700 | size-m controls, chips, segmented |
    | control-s | 0.75rem / 700 | size-s and xs controls, tooltips |
    | meta | 0.8rem / 600, muted | secondary text, help, counts |
    | label | 0.7rem / 700, uppercase, 0.06em | small group labels |

    Weights mean one thing each: 400 body, 600 secondary, 700 controls and
    emphasis, 800 titles only. Field text is 1rem, the one deviation from
    body, because an iPhone zooms in on a focused field below 16px. No
    `text-transform` outside the label role: labels are written in sentence
    case in the source instead of capitalized from values.
22. **Text colours.** Text is ink (neutral-light), muted (text-muted) or
    link. One link token, `6deg 92% 80%`, halfway in lightness between
    primary-light and primary-text, replaces both wherever they colour text
    (links, tag names, the facts source, post tools, the sync link, dtext).
    primary-light stays for graphic accents (focus outline, the sun, step
    dots). A new `--danger`, `1deg 78% 66%`, redder than the link and the
    buttons and as light as before so it stays readable under the
    spotlight, colours destructive actions (9); the confirming button uses
    it as its fill.

## Surfaces, radii, motion

23. **Four surface levels**, and no other container backgrounds (today
    there are about twenty).
    0. Page: the sky (`--sky`) with grain.
    1. Surface: cards, lists, settings panels. `--surface`, no border,
       `--radius-m`.
    2. Sunken, inside a surface: tracks, fields, nested panels such as a
       board's account panel. `--fill-track`.
    3. Float: popouts, dialogs, menus, the palette, floating controls. Glass
       with blur and the rim light. Dialogs are glass too: the vault dialog
       loses its own border and compl-dark.
    Fills belong to controls, not containers: tonal, tint, sunset and glass.
    The blue `compl/35%` and `compl/60%` of the reply chip and the quote
    summary become tonal.
24. **Radii.** Four sources only. Full: controls are pills or circles, and
    fields take half their single-line height (7). `--radius-m` (1.25rem):
    surfaces of levels 1 and 3. `--radius-s` (0.75rem): tiles, thumbnails
    and pictures (today 0.5rem in the desktop gallery and 0.7rem in
    relations). `--radius-xs` (0.35rem, new): keycaps and small marks such as
    the shape glyphs, replacing 2, 3 and 4px and 0.45rem. Anything nested is
    concentric (outer = inner + gap, computed in `calc()`); derived values
    are allowed, literal ones are not.
25. **Motion.** Three durations and two curves, and no literal times in
    components (today there are about twenty). `--dur-snap` 150ms with
    `--ease-out-soft`: colour, opacity, hover, small state changes.
    `--dur-glide` 280ms with `--ease-out-soft`: size, position, chevrons, a
    popout's entry. `--dur-spring` 520ms with `--ease-spring`: thumbs,
    toggles, settling, sliders. Long effects are named exceptions: the
    spotlight's 500ms fade, the favorite's ignition, the stale search pulse
    and the touch ripple. `--gallery-ease` (the same curve) merges into
    `--ease-out-soft`. Reduced and no motion stay global in interface.css.

## Follow-ups

- ~~After the type roles (phase 1), some elements read a little oversized.~~
  Resolved on 2026-12-13: with every phase in, the sizes read in balance. Field
  text stays visibly larger at 1rem, kept because a smaller size makes iOS zoom
  in on focus.
- The tag suggestion list shows a sharp copy of the content under it beside
  the blurred one ("Oldest" of the sort control, like a misted window). Seen
  by the user in Yab's Chromium tab at 100% on the MacBook display; not
  reproduced in an agent tab of the same browser, even with the glass fill
  removed. Parked by the user on 2026-12-12.
  Tried on 2026-12-13: the glass moved to a box that does not scroll
  (`.suggestion-glass`), the list scrolls inside it. Waiting for the user's
  check, since it never reproduced here. It did not help (Chrome and
  Canary); the list is now solid `--surface-raised`, a named exception.
- Switching between the sample and the original sometimes moves the picture
  on the stage: the two files do not always share a framing or aspect ratio,
  so the fitted image lands elsewhere. Seen by the user on 2026-12-13 while
  testing the quality control; it belongs to the stage, not to this work.
