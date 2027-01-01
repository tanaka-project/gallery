# Tanaka design system

The binding reference for how Tanaka's interface looks and behaves.
`/kitchen/controls` renders the shared classes and components with an ID
for each variant.

## How binding

The document has three levels. It is strict where consistency matters and
leaves room for layouts that are one of a kind.

- **Rules (must).** Marked **R**. Code that breaks a rule is a bug.
- **Defaults (should).** Marked **D**. Which control fits which job. A
  component may deviate when its layout needs it. Comment on non-obvious
  deviations.
- **Exceptions (named).** Listed at the end with their reason. A place that
  needs to break a rule becomes an exception here first; an unlisted
  exception is a bug.

Every value below lives in a token in `client/src/styles/color.css` (or the
type roles in `base.css`). Components use tokens and derived `calc()`
values, never literal sizes, colours, radii or durations.

## Foundations

### Colour

Palette tokens stay as they are (`--primary-*`, `--compl-*`, `--neutral-light`,
the Sunset Orange accents). On top of them:

| Token | Value | Use |
|---|---|---|
| ink | `--neutral-light` | default text |
| `--text-muted` | 224deg 18% 74% | secondary text, meta, labels |
| `--link` | 6deg 92% 80% | every link and accent text: inline links, tag names, the facts source, post tools, the sync link, dtext |
| `--danger` | 1deg 78% 66% | destructive actions, error text and notices; the fill of the button that confirms a destructive action |
| `--primary-light` | 6deg 84% 75% | graphic accents only: the focus outline, the sun, step dots |

`--link` replaces `--primary-text` and `--primary-light` wherever they colour
text. Fills for controls: `--fill-tonal`, `--fill-tint` (a toggle that is
on), the sunset gradient (selected, primary), `--fill-glass`, and
`--fill-track` (tracks and fields).

- **R** Text in a tag category colour reads at 4.5:1 or more on its surface.
  The base colours hold on the page; on the lighter panel and raised
  surfaces (`.tag-search`: the search panel, its terms and suggestions) they
  rise in OKLCH lightness, hue and chroma kept.

### Type

One family, Sora (variable, 400–800). Nine roles:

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
| label | 0.7rem / 700 | small group labels |

- **R** Every text takes a role through its token (`--type-display` to
  `--type-label`, and `--type-field`). Glyph sizes follow the control
  (see Sizes), not a role.
- **R** Weights mean one thing each: 400 body, 600
  secondary, 700 controls and emphasis, 800 titles only.
  Headings at the heading role are 700; 800 is for the display and title
  roles. Named exceptions: the error page's drawn message (oops) and the
  tiny numbers inside the gallery appearance pill's shape glyphs.
- **R** Field text is 1rem, the one deviation from body: an iPhone zooms in
  on a focused field below 16px.
- **R** No `text-transform` anywhere. Labels are written in
  sentence case in the source, never uppercased.

### Spacing

| Token | Value | Use |
|---|---|---|
| `--space-1` | 0.25rem | inside a wrapper: between segments, a pill's or track's padding around its buttons, between icon buttons in a cluster |
| `--space-2` | 0.5rem | between neighbouring controls in a row: text buttons, chips, dialog actions, a button under a notice |
| `--space-3` | 0.75rem | between a control and the text beside it; between rows of controls |
| `--space-5` | 1.5rem | between groups |

- **R** Gaps between controls come from this scale. No other values.
- **R** Blocks stack by the scale too: rows of controls `--space-3` apart
  (a compact list of switches `--space-2`), blocks inside a card or panel
  `--space-4`, groups and sections `--space-5`.
- **R** A glyph and its label inside a control (an icon and text, an avatar
  and a name) are `--space-2` apart, the same as neighbouring controls.
- **R** When labelled controls sit at opposite ends of a row, place each
  icon on the outside, nearest its edge of the container. Help leads with
  its icon and Sign out ends with its icon in the mobile Home header.
  In centred controls and centred groups, put the icon before the label.
- **R** Lines of one item (a row's title over its meta, a label over its
  description) take no gap: the leading spaces them, like lines of a
  paragraph, so the space grows with the text and with the user's text
  spacing. The scale is for space between items.
- **R** Two round highlights never touch. Quiet icon buttons may sit tight,
  but then they form a **button group**: one shared pill with no fill, which
  shows only through hover and the spotlight, as one shape (move up and
  down, the add and exclude tools of a tag). Markup: `.button-group`
  around `.button`s; the group takes the hover layer and the spotlight as
  one pill, a button keeps only its own states, and hit areas grow only
  up and down so neighbours never overlap. In a row that shows its own shape the
  group takes the row's corner instead of a pill (Radii).
  Filled buttons (tonal, glass) are always spaced by the scale, at least
  `--space-1` (previous and next in post navigation, the wiki footer).
- **R** Different kinds of control side by side keep a gap from the scale:
  an icon button beside a text button, a filled control beside a quiet one.
- **R** Text lines up with text. Text that belongs to a control (a field's
  label, help, hint or error, a group's label) starts where the text inside
  the control starts, not at the control's edge. That inset belongs to the
  control's size: `--inset-l` 0.9rem, `--inset-m` and `--inset-s` scaled by
  height. Fields pad by it; `.field` indents the label of any control it
  holds (field, segmented, slider) by it, so every label in a form shares
  one line; a hint under a field uses it as its margin. `.field-m` and
  `.field-s` hold smaller controls; a wrapper around a field inside
  `.field` (a unit suffix) takes `.field-box`. Buttons keep their own
  padding: their text is centred.
- **R** A label belongs to its control by proximity: it sits `--space-1`
  from the control, and the control's group keeps at least `--space-3` from
  anything else, so the label never reads as loose text in the layout.
- **D** A sunken panel that holds only fields and buttons gets its label
  above it, outside, so every corner holds a control and stays concentric.
  A panel that mixes text and controls is fine; its text follows the two
  rules above.

### Cursors

- **R** The cursor follows the line between a button that acts and a link
  that goes. Links take the hand: inline links, tag names, rows and tiles
  that navigate, Original file. Every control keeps the default arrow:
  buttons, switches, segmented, radios, checkboxes, triggers, selects,
  summaries. A control shows it can be pressed by lighting up, not by the
  hand.
- **R** A special cursor only where it says more: the stage's zoom, pan and
  dial cursors, `col-resize` on the column handle, `grab` and `grabbing` on
  the slider. A disabled control keeps the arrow, not `not-allowed`; its look
  already says it is off.
- **R** `body` defaults to `cursor: default` so UI chrome, headings and labels
  never show the text cursor. Links (`a[href]`) keep `cursor: pointer`, and
  editable fields, code, `.dtext`, notes and error notices keep `cursor: text`.
  Text stays selectable by default so drag-selection and native link drag keep
  working; interactive controls (the control core, `summary`, `.check`,
  `.field`), images, and static UI headings/labels set `user-select: none`.

### Sizes

| Token | Value | Use |
|---|---|---|
| `--size-l` | 2.75rem | default controls, the touch target |
| `--size-m` | 2.25rem | compact controls, rows |
| `--size-s` | 1.85rem | controls inside fields and dense rows |
| `--size-xs` (new) | about 1.35rem | buttons inside a chip or a line of text |
| `--size-tile` | 4.65rem | tile actions |

- **R** Every control is one of these sizes. Controls below l keep a 44px
  hit area through `::before`.
- **R** Size classes are named after the tokens: `.button-m`, `.button-s`,
  `.button-xs` (they replace `.button-small` and `.button-tiny`). The same
  suffixes apply to segmented controls and chips.
- **R** All static UI glyphs live in `client/src/icons/<group>/<name>.svg`
  and render through `<Icon>` (`components/icon.vue`, Vite SVG sprite) on a
  `24×24` viewBox with default `2` stroke, round caps and round joins, coloured
  via opaque `currentColor` (no `<img>` icons, no hardcoded hex fills/strokes
  in `ui/`, no ad-hoc inline SVGs for standard actions or chevrons). Never put
  alpha in an icon's `color` (e.g. `hsl(… / 65%)`): multi-path SVGs composite
  their overlaps visibly; use an opaque token like `--text-muted`, or solid
  `color` with `opacity` on the `<svg>` element itself. Generic UI glyphs in
  `icons/ui/` come from Lucide; `icons/{page,preferences,rating,mode,gallery}/`
  hold Tanaka's hand-drawn icons (which stay as drawn). Choreographed animated
  icons (`navigation.vue`, `preferences.vue`, `FavoriteStar`, `RecentsIcon`,
  `SyncGlyph`) stay inline because `<use>` cannot animate internal paths, and
  share the same `.icon` sizing rules. `/kitchen/icons` lists every sprite icon
  side by side in real control contexts, and `node scripts/icons.mjs validate`
  guards the convention in CI.
- **R** Glyphs in controls are sized by their context, not per-component
  overrides: `1.25em` in `.button` and `.pop-menu-item` / `.ctx-menu`,
  `1.5rem` (24 px) in `.tile-action`, and `1em` for `.chevron`. Icon-only
  buttons keep their size class's font size so the glyph follows.

### Radii

- **R** Four sources only:
  - full: controls are pills or circles, and fields take half their
    single-line height;
  - `--radius-m` (1.25rem): surfaces (cards, lists, popouts, dialogs);
  - `--radius-s` (0.75rem): tiles, thumbnails, pictures;
  - `--radius-xs` (0.35rem): keycaps, inline code, spoilers.
  Tiny glyphs drawn in CSS (the preview shape glyphs, relation diamonds) are
  drawings, not containers, and keep radii in proportion to themselves.
- **R** What sits in a corner decides that corner:
  - a control close to the corner (gap up to `--space-3`): the container is
    concentric with it, the outer radius being the inner radius plus the
    gap, computed with `calc()`, with the gap even on every side. When a
    control does not fit, use a smaller size rather than growing the
    container;
  - text in the corner: its inset is at least the corner's radius, or it
    follows the text alignment rule below and clears the curve that way;
  - anything farther from the corner than its radius: the container keeps
    its level's radius and nothing needs to be concentric.
- **R** A row with a shape of its own (a fill, a hover or active highlight,
  the spotlight) is such a container for the controls at its edge: they sit
  inset evenly on every side and take the row's radius less that inset,
  instead of a pill (a list row's add, exclude and wiki tools: the row's
  `calc(--radius-m - --space-2)` less `--space-1`). A row that never shows
  its shape draws no corner to match, so its controls stay full pills.

### Surfaces

- **R** Four levels, and no other container backgrounds:
  0. Page: the sky (`--sky`) with grain.
  1. Surface: cards, lists, settings panels. `--surface`, no border,
     `--radius-m`.
  2. Sunken, inside a surface: tracks, fields, nested panels. `--fill-track`;
     every track and field is pressed in with `--sunk` (segmented, StateSwitch,
     slider, radio track, checkbox); fields are not.
     Wells that hold a value (the checkbox, the radio and slider tracks)
     are also pressed in with `--sunk`, the opposite of raised glass.
  3. Float: popouts, dialogs, menus, the palette, floating controls. Glass
     (`--fill-glass`, the popout blur, the rim light), `--radius-m`.
- **D** Glass is for what floats over scrolling content or a picture: the
  header (signed in or not), floating buttons, controls over the grid,
  popouts and dialogs. Nothing else is glass, and glass has one fill.

### Motion

| Token | Curve | Use |
|---|---|---|
| `--dur-snap` 150ms | `--ease-out-soft` | colour, opacity, hover, small state changes |
| `--dur-glide` 280ms | `--ease-out-soft` | size, position, chevrons, a sheet sliding in |
| `--dur-spring` 520ms | `--ease-spring` | thumbs, toggles, settling, sliders |

- **R** Popouts, menus and dialogs move one way (`motion.ts`): `springEnter`
  grows them from 0.5 on the pop spring (about 1.1s to rest, a 7% swell at
  200ms) while they fade in over 400ms (easeOutExpo); `springLeave` shrinks
  them back to 0.5 and fades them over 200ms, easing in. Reduced motion
  keeps the fade. Modal backdrops dim the page without blur (the glass surface
  carries the blur) and fade in and out with the modal. A popover runs `springEnter` from its `toggle` event,
  hidden from `beforetoggle` until then, so it is laid out when it grows,
  and leaves through `popoverLeave` from `beforetoggle`: an inert copy in
  the top layer plays the exit. Never draw a popover's exit in CSS
  (`allow-discrete`): Safari lacks `overlay`, so a closing popover drops
  out of the top layer and fades under the page. Never imitate the pop
  with `--ease-spring`: that curve is shorter and bouncier, for thumbs and
  toggles.
- **R** A popout grows from the point that opened it: where the pointer
  pressed its trigger, or the trigger's middle when it opened from the
  keyboard (`growFrom`; PopTransition applies it, its `origin` is only the
  fallback). It leaves toward the same point. A sheet from the bottom edge
  slides instead.

- **R** Size changes of containers that grow or shrink in place (tabbed
  modals, disclosures, expanding panels) glide smoothly over `--dur-glide`
  with `--ease-out-soft` (`v-glide-size`); reduced motion snaps.
- **R** Transitions use these tokens, never literal durations or curves.
  Choreographed effects (keyframe animations, staged reveals with delays)
  keep their own timing and are named exceptions below; a delay may be
  literal when it sequences steps.
- **R** Reduced and no motion are handled globally in `interface.css`;
  anything animated by script (springs) checks `reduceMotion()` and snaps.

## The control core

Every control shares one state machine in `base.css`.

- **R** Every button, segmented item, chip, tile action, trigger, nav link,
  row and listbox option uses the core classes. No control styles its own
  hover, press, focus or selected state.
- **R** Hover and press change only the translucent layer over the fill.
  Press scales to 0.95 (rows do not scale). Disabled is opacity 0.45.
- **R** Pointer light: the spotlight spills across the hovered group, a tap
  gives a ripple, and the glass rim follows the pointer. Every control gets
  it, including quiet buttons that read as text. Lighting off removes the
  light, not the states.
- **R** Focus is a 2px outline in `--primary-light` at offset 2px, the same
  on every element, with no glow. Rows in scrolling lists and tiles in a
  grid without gaps draw it inset (offset −2px). Fields show focus with the
  outline only.
- **R** State lives in ARIA, never in a class:
  - one of several (`role=radio` with `aria-checked`, `role=tab` with
    `aria-selected`, `aria-current`) is lit with the sunset, with the sliding
    thumb in a group, and ignores hover;
  - a single toggle (`aria-pressed`) is the wine tint, and the sunset on
    glass, where a tint is unreadable;
  - an open trigger (`aria-expanded`) holds the hover layer.
- **R** A button does something; a link goes somewhere. Links that navigate
  have no shape and underline on hover and focus, in `--link`. Buttons
  always have a shape, even quiet ones that read as text, and it lights on
  hover.

- **R** Layers. The page content (`main`) is one isolated stacking
  context: a z-index inside it only orders things within the page and can
  never rise over popouts or chrome. Above it, in order: popouts
  (`--z-popout`), toasts (`--z-toast`), the header and mobile chrome
  (`--z-chrome`). Tooltips, the post peek and dialogs use the top layer.
  Never add a z-index outside these to win over a popout.

## Controls

Which control fits which job. All are **D** unless marked **R**.

- **Buttons.** Tonal by default, primary for the main action of a view,
  quiet where several actions sit together. Sizes l, m, s, xs.
  A quiet button under or beside text takes `.button-hang`: its shape
  hangs into the margin and its label lines up with the text.
- **Destructive actions** (**R**). An action that removes or revokes
  something for good is quiet danger (text in `--danger`). The button that
  confirms it, in a dialog or as a second click, is danger with a fill,
  the strongest in its row.
- **Icon buttons.** Round, tonal, quiet or glass, sizes l to xs. Tight
  clusters of quiet ones form a button group.
- **Toggle.** A button with `aria-pressed`: one thing on or off. A chip
  that toggles is a filter toggle chip instead (below).
- **Segmented selector.** One of several, side by side, with text labels.
  Sliding thumb, arrow keys. Its width carries its role:
  - full-width (or centred in a header) without a field label: choosing
    between views or sections (Recents, modal tabs, search sections, viewer
    panels);
  - compact, content-sized, inline opposite its label in a row: choosing a
    value (like a multi-state switch with visible labels). Never stretch a
    value segmented to full width under a tab bar.
- **State switch** (`StateSwitch`, `components/stateSwitch.vue`). The state of one thing, where every
  option has an icon: compact icons, and the selected one widens into a
  pill that reveals its label (Original/Square, Off/Blur/On, Details on
  hover, every On/Off setting, which gets On and Off icons). It can hold
  more than two states. Sizes s and m (m in settings rows). A
  `PreferenceChoice` whose options are only `false` and `true` renders one.
  With two states, a tap anywhere on it flips it, the selected half included.
- **Radios** (`RadioList`, `components/radioList.vue`). One of several, stacked, one option per row with room
  for a description (offline mode, sort order). Size m for rows with a
  description, s for one-line options in a dense panel (the search sort). Rows are core rows; one
  vertical pill track runs along their start, and choosing slides a sunset
  ball to that row, on the line of the option's name rather than the
  middle of the row; the track ends on the first and last names. The rows are plain text, not lit rows: unchosen labels
  are muted, the chosen one ink, and hovering a row shows where the ball
  would go: a small ghost ball glides out of the chosen one to that row. Built
  on real inputs through the label.
- **Choosing between StateSwitch, Segmented, RadioList and Select** (**D**).
  - *StateSwitch* when every state has an obvious icon (2–3 states, e.g.
    On/Off, Off/Blur/On) and compactness matters.
  - *Segmented* for 2–4 short one-word labels side by side that never crowd or
    wrap: full-width for view/tab switchers, compact inline opposite a label
    for a quick mode choice.
  - *RadioList* when labels are longer than a word, when options benefit from
    a short description, or inside a form/dialog where another horizontal pill
    bar would clash with tabs or crowd narrow widths.
  - *Select* for longer lists of plain words (boards, albums, delay presets).
- **Checkbox** (the native input, styled in base.css; `.check` is its label). Round, about 1.35rem, on the track fill, sunk (`--sunk`) with a light
  rim so an empty box reads on a dark page; a faint tick fades in on hover.
  Checked fills
  with the sunset and draws a tick. For an item in a list that is in or out
  (show a block, select a history entry, remember me), where a switch would read as a setting. Built
  on real inputs through the label.
- **Chips.** Tokens only: a filter, a label, a quick suggestion, or a filter
  toggle. Never one of several.
- **Filter toggle chips** (**R**). A chip that checks on and off (any of
  several: boards, file types, Modified) is `.chip-check`: a label around a
  small native checkbox at its start, which carries the state, so the chip
  keeps its tonal fill and reads apart from chips that only inform or act.
  The box sits as far from the chip's start as from its top (`--chip-size`,
  `--box` for a size-s chip), and a click anywhere on the chip toggles it.
  Not `aria-pressed` on a chip: its wine tint barely shows on a surface.
- **Triggers and selects.** A trigger opens a popout or expands in place.
  Every select is a trigger: a tonal pill with the chevron, since it picks
  rather than takes typing. A choice of plain words (an order, a limit) is
  a native select; one that needs more than words is a pop menu (below).
  Its text stays 1rem (an iPhone zooms in on a smaller one). A native
  select cannot carry the pointer light, so it sits inside
  `<span class="trigger select">` with a `.chevron`: the wrapper has the
  fill, light, ripple and focus, and the select keeps the platform picker.
  Beside compact controls (a panel's order) it is `.select-s`, sized as
  `.trigger-s`; its smaller text relies on the viewport's `maximum-scale=1`
  to keep an iPhone from zooming in. One chevron everywhere, at 1em, turned with
  `rotate` over `--dur-glide` (`.chevron`, turned by `aria-expanded` or an
  open `<details>`). `<details>` has no native marker; its summary is a
  trigger (`.trigger-s` beside text).
- **Popouts and menus** (**R**). One component for a menu that pops out
  of its trigger: `PopMenu` (popMenu.vue, Controls kitchen D5). Use it for
  a choice whose items carry icons, groups, counts or an action beside them
  (the search scope), and for a list of actions (Add criterion). A plain
  choice of words stays a native select, which brings the platform's picker
  and needs none of this.
  - Mechanics: a popover (`popover="auto"`) in the top layer, opened by the
    trigger's `popovertarget`, so a second press on the trigger, a click
    outside and Escape close it. Escape closes only the menu, never a dialog
    or sheet around it. Choosing an item closes it.
  - Roles and keys: `role="menu"` with a label; items are buttons with
    `menuitem` or `menuitemradio` (`aria-checked`), `tabindex="-1"`, class
    `.pop-menu-item`; a group's heading is `.pop-menu-label`, hidden from
    assistive tech. The trigger has `aria-haspopup="menu"` and
    `aria-expanded`. On opening, focus goes to the checked item or the
    first; arrows, Home and End move it; on closing from inside, focus goes
    back to the trigger.
  - Look: glass, `--radius-m`, items with radius `--radius-m` minus the
    menu's padding; the checked item is lit with the sun, as the current
    place is. At most 28rem tall, then it scrolls without chaining.
  - Placement: under the trigger, lined up with its start (`align="end"`:
    its end; `hang` when the trigger hangs into the margin), above it when
    there is no room below. It anchors to a wrapper, not the trigger, which
    scales when pressed. CSS anchor positioning places it; PopMenu also
    measures it, since Safari 26 never flips on a scrolling page.
  - On the phone (`sheet`): a card from the bottom edge, full width, with
    tall rows and the safe area below them; it slides up and back down.
    It opens over a scrim that dims the page toward the card (a gradient
    clearing upward). A tap on the scrim closes it and presses nothing under
    it, so the sheet is a manual popover with no light dismiss: a press that
    began before it opened (a long press on a row) leaves it open on
    release. Escape and choosing an item close it as before.
  - Motion: the popout motion above (grows from the point that opened it,
    leaves through `popoverLeave`).
  - Older popouts (galleryOptions, gallerySidebar) toggle with `v-if` or
    `v-show` inside PopTransition; they move to PopMenu or to a popover
    when they next change.
- **Fields** (**R** for the shape). Radius half the single-line height: one
  line is a pill, a field that grows becomes a rounded rectangle with the
  same radius, so a round button in its corner stays concentric. Text 1rem.
  For a pill that owns the surface and focus, use `input.field-inner`.
  Its padding keeps the browser from clipping the first letter. Check
  a leading `j` at rest and after scrolling a long query back to the start.
  Fields are not sunk. Inputs, textareas, the
  palette (a pill set in the panel by `--space-2`, the panel concentric
  with it) and the shortcut search all follow it.
- **Slider** (`RangeSlider`, `components/rangeSlider.vue`; **R** that native
  ranges are not used). `live` reports the value while it moves, for a
  preview that follows it (the gallery grid). A custom
  `role=slider`: a 1.35rem pill track, sunk like the radios' track; a sunset fill grows from the start to
  the value with a round end, and at the minimum it is the radio's ball. No
  visible thumb. Optional step dots on the centre line, lighter under the
  fill; the dot at the value stays visible, white and 1.6× larger. Dragging
  follows the pointer with a gentle pull toward the nearest step and settles
  on it with a spring on release; arrows, Page, Home and End step with the
  same spring.
- **Rows** (**R**). One row for every list: core `.list-row`, size m, a
  radius concentric with its list, press without scale. The keyboard's
  active option in a listbox gets the hover layer, so mouse and keyboard
  look the same. No dividers anywhere. Rows stand `--space-1` apart, so
  each lights on its own under the pointer rather than one surface. A list
  can pair a native checkbox with a multi-line summary using a
  `.list-main.check` label. A list of suggestions or results floating
  over content is glass (the popout
  surface), never a bare translucent fill.
- **Navigation links.** The shape follows the context (a pill in a bar, a
  tile in the mobile sheet, a row in a list). The current place is always
  marked with the sun (`v-thumb:sun` under a bar link or a tile,
  `v-thumb:sun-start` centred in the row's start padding in a vertical
  list); its text stays ink.
- **Keycaps.** `kbd` is an inert label in three sizes: inline (1.5em of its
  text), `.key-s` (`--size-s`) in lists, `.key-l` (`--size-l`) in the
  key-capture field. A key inside a button (a shortcut hint) is 1.4em at 0.9em
  text, inside the button's padding. A button that holds keys is a core quiet
  size-s button; its caps sit inside its padding, so they are a little
  smaller than `.key-s`, and its corners are concentric with the caps
  (cap radius plus the gap), not round.
- **Tile actions.** An icon over a short label, `--size-tile`, in a grid
  with `data-spotlight`. Post actions fill their three equal tracks and share
  the row height, keeping icons aligned when a label wraps.

## Named exceptions

| Place | What differs | Why |
|---|---|---|
| Print stack artwork | Series use a rounded spine, ribbon and soft gutter shadow. Collection cards use radius-s, a small contact shadow and perspective tilt. A critically damped spring follows the pointer. Reduced motion selects images directly. Hidden items use patterned book jackets, stamped paper or photo backs in a stable print palette. | These are illustrations of physical objects on the album and pool covers. Controls and captions retain the normal surfaces and type. |
| Search field | the one light surface: a neutral-light pill in `--accent` ink; its buttons are core quiet icon buttons under `.on-light`, an inverted (dark on light) set of layers and a darker, fainter spotlight (`--light-c`, `--light-a`). The search button alone takes no fill or spotlight: the glow under the lens (the one that pulses when the search would change) grows as the pointer comes near (`[data-near]`, `--near` from the spotlight) (a cubic rise, measured from the button's edge) up to a full, strong orange on hover and press, where the lens turns white; while the search would change, a diagonal glint loops through the lens with the pulse. So search reads as the cornerstone and no fill fights the lens's handle | the main input of the app, and its signature |
| Mode pill | buttons on the sunset gradient; the open mode is the white inverted thumb, and the focus outline is ink (`.on-gradient`) | the header's and mobile pill's identity |
| Rating strip (`ratingStrip.vue`) | four icon toggles with no pressed fill (the icon's own colour carries the state): an excluded rating fades under a strike. One caption under the track names the rating under the pointer or focus and otherwise sums up the strip; it changes like a ticker, vertically between the summary and a rating, horizontally between ratings, and cross-fades on a change of state. On the phone search bar the strip sits beside the round filter icon button with a transient pill hint on tap | four ratings at a glance, with names that never have to fit inside a toggle |
| Blur curtain (`blurCurtain.vue`) | a right-anchored threshold slider (`role=slider`, 0–4) over four monochrome rating icons and a fifth off-detent dot: a translucent fill with the censored-post screentone dots rests rolled up over the dot at Off, slides left with the slider's spring physics while blurring covered icons directly (avoiding nested `backdrop-filter` sharp-copy glitches in Chromium inside glass popouts), and clears to a salmon outline while `B` reveals everything | visually separates app-wide blur from the search panel's coloured rating filter and echoes blurred post previews |
| Tag suggestions | a solid `--surface-raised` list, not glass, though it floats | the blur painted a sharp copy of the controls under it in Chromium (moving it off the scroller did not help), and over the search panel's own controls glass adds nothing |
| Stage | gestures, cursors and the zoom dial; Notes, Find and zoom share `.stage-pill`, with size-s controls inset equally inside size m. Visibility and Find have separate touch targets on annotated posts. The glass zoom pill in the opposite corner (zoom out, the readout toggling fit and 1:1, zoom in) appears on mouse movement and, with touch, while zoomed; the dial's ticks and readout keep their own type. A video draws its own player instead of the browser's (`stageVideo.vue`): a glass bar over its lower edge, concentric like the zoom pill (play, time, a seek slider, a group of loop, sound and full screen), shown while paused, after the user's own actions, on mouse movement and while the pointer or focus is on it, toggled by a tap, never by playback itself (a loop does not bring it back); a mouse click on the video plays or pauses it, and the pointer hides while a video, not an ugoira, plays unattended. Videos and ugoira zoom like pictures (wheel, pinch, keys and the zoom pill), but a click keeps playing and pausing. Before the first play, and whenever an ugoira stands still, a glass play button of size l sits in the middle; an ugoira has no bar, and a click or tap pauses it | direct manipulation of the picture; the browser's controls covered the picture on iOS and returned on every loop in Chromium |
| Tag ghost | the tag names drawn over a blurred tile scale with the tile (`cqh`) | they are part of the picture, not text to read |
| Tile badges (`post.vue`) | passive badges on gallery tiles share one dark pill surface (`hsl(var(--compl-background) / 72%)` with `--glass-edge`, no `backdrop-filter`) inside `.post-frame` so they lift with the picture: bottom-left icon circle→pill (blur eye, sunset favorite star outside Favorites, play for video, frame stack `ui-frames` for GIF/ugoira), top-left `Deleted`, bottom-right reverse-search percentage tinted by confidence (`>= 85%` green, `>= 55%` amber, `< 55%` muted); top-right stays reserved for selection checkboxes | avoids costly `backdrop-filter` across dozens of tiles while keeping every corner distinct and collision-free |
| Favorite activation (viewer and Controls kitchen A2) | SR foregrounds may extend halfway into the gap between adjacent tiles. SSR backgrounds remain clipped to the tile. Thirty-four alternate activation sequences use expanded effects around the star, with the tile fade and fill timed to each arrival. Shooting star uses a two-colour comet trail. SR studies also use pink petals, theatre lights with a red stage mark, turquoise crystal fragments and a red thread. Star Seeds uses five coloured lights, SSR Twinkle Imagination briefly covers the tile with a clipped blue sky, coloured trails and a white pulse. Unlimited Blade Works uses a cropped sunset, silhouetted swords, gears and embers. Itano Circus fills the tile with space and a planet limb, with white missile smoke converging on the star. Time Stop uses a gold-to-violet sky with a large spinning outline of the star. An inverted dome freezes it with its afterimages and holds silver knives still, then the outline snaps down into the icon. Thermoptic bends teal rain and a hex grid around an invisible star that settles onto the icon, then decloaks with cyan and magenta glitch bands. Nichijou has no backdrop. The Preferences controls key, in the text colour behind the star, slides out along its shaft and winds twice with its own motion, then a jagged cel-shaded flash throws the key away. Hand-drawn banks of smoke roll apart on held frames. A final curling wisp escapes the star before it lights after a pause. Endless Eight cuts seven progressively shorter Classic turns before the eighth finishes with sparks. Seizon Senryaku draws a red transit line on an ivory map and splits an apple around the star. Third Impact folds a crimson sea and rising light crosses into a dark eclipse. Donuts uses stepped pencil drawings on punched paper, red corrections, a grease ring and an approval stamp. Moon Prism wraps a blue star in pink ribbons that open into a bow over a gold crescent. The medallion recedes and the star settles onto its original outline. READY!! brings two spotlights together over a wave of audience lights. In Vacuum Butt Cannon the former heart flips upside down and launches the star off a floating arena. The returning star knocks the heart into the water. The World of the Drawings animates a pencil plan on twos, then colours the machinery as it stamps out a star. SR Nullpo uses two Japanese captions and a brief comic impact. Bocchi.exe shakes the outline, melts into a pink puddle with two loose coloured squares and springs back. Haruhikage drops three blue notes when a silent Japanese interjection startles the star. Tanaka desu! swings a handwritten white name tag on the star. Harapeko serves a red dish of tofu and releases two puffs of steam. Sandevistan leaves stepped cyan-to-pink star echoes. ZING! pulls the original heart and star into a pink flare, then sends blue-white sparks past a hand-lettered ビビーン and then keeps the sunset heart as the local pressed state until removal or unmount. Absolute Destiny draws a pink rose and thorn ring before scattering petals. Haruka trips and loses her red bow, which lands beside the star and fades. Reunion pairs pink and turquoise stars. | The viewer selects one effect per addition. Kitchen A2 plays the same effects without changing favorites. |
| Favorite in post actions | The tile tint and star glow fade in over 460ms after a 140ms lead or a delay set by the selected effect, then fade out over 320ms on removal | keeps the tint behind the turn and lets the sparks finish independently |
| Floating favorite | The pressed star carries the sunset gradient on the same glass as the unpressed control. Only icon-sized SVG animations play here | keeps the gradient visible over a picture |
| Recents divergence meter | The desktop link temporarily replaces its icon and label with a centred 96 × 26 SVG readout. Mobile history changes use the same tubes in the Undo bar. Controls kitchen N3 compares both display styles. Orange wire digits use a 1.5 unit stroke, a short afterglow and staggered switching. | The orange discharge and optional glass envelopes identify the Nixie display at menu scale. A local green arc sweeps into the display and an amber trace returns to the microwave. The letters flicker on in a shuffled order. The special reading holds for an extra second. |
| Effects | navigation activation (Posts turning the pleated hem, Albums inserting a Polaroid under the partly open cover, Pools swapping pictures and crossfading their fills), preference icon activation (Controls winding twice, Interface switching posts behind the profile popout, Post viewer scanning the lens, Content & filters replacing the steam, Board connections cycling school IDs, Webhooks pulsing the Copland OS core through its arcs and three nodes, Data & storage rolling three times and sparkling, Privacy laughing between two image glitches, Account & security lifting the key with two wingbeats), keyframe animations (touch ripple, the favorite star turning, filling and sparkling, sheens, loaders, the stale search pulse, the fresh comment, tile arrival), the spotlight's 500ms fade, the blur reveal of censored pictures and pins, the zoom dial's and stage's choreography | effects, not state changes; their timing is the design |
| Countdown line (`CountdownLine`) | UI that goes away by itself (the Recents Undo bar, the shortcut toast) draws a 2px line in `--primary-light` at 45% along its foot, on the straight part between its round ends, and runs it out linearly over the time left | its duration is the timer's, not a motion token; it says the UI is leaving before it does |
| Press | the press scale settles in 90ms | feedback has to be immediate, under `--dur-snap` |
| BETA badge (`betaBadge.vue`) | literal uppercase `BETA` at weight 800 in a small sunset pill (`--primary-gradient`, no glow, `--type-label`) | a release-stage mark paired with the `ka` mini logo in the About link, the About page heading, and account cards; matches the mini logo's optical height inside `.button` |
