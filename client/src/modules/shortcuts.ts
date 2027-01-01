import { useLocalStorage } from '@vueuse/core'
import { controls, sequenceDelay } from '@/modules/controls'
import { computed, onActivated, onDeactivated, onMounted, onUnmounted, ref, shallowRef } from 'vue'

// Tanaka's keyboard shortcuts (docs/keyboard-shortcuts.md). The catalog names
// every shortcut once, with its keys and label; the palette, the Go to hint,
// the shortcut sheet and control titles read it. Pages and components bind
// handlers to catalog entries while they are on screen, so a key does what
// the visible context offers.
//
// Key notation, space-separated for a sequence ("g p"):
// - a lowercase letter, or a printable symbol such as "?", matched by
//   `event.key`, so letters follow the label on the key in any layout;
// - `digit`, the digit row 1–9 matched by `event.code` (the Czech layout puts
//   ěščřžýáí there), handed to the handler as a number;
// - `Digit0`, `Minus`, `Equal`, `BracketLeft`, `BracketRight`, matched by
//   `event.code`; Minus and Equal also take the numeric keypad;
// - a named key: ArrowLeft, Enter, Escape, Home, Delete…;
// - prefixes `shift+`, `alt+` and `mod+` (⌘ on Apple platforms, Ctrl elsewhere).

export type ShortcutGroup = 'Global' | 'Go to' | 'Grid' | 'Post' | 'Album' | 'Search' | 'Pins'

export interface ShortcutEntry {
  id: string
  keys: string[]
  label: string
  group: ShortcutGroup
  /** Hidden from the palette's actions, for keys that only make sense pressed. */
  keyOnly?: boolean
}

export const defaults: ShortcutEntry[] = [
  { id: 'search', keys: ['q'], label: 'Search tags', group: 'Global' },
  { id: 'scroll-up', keys: ['w'], label: 'Scroll up', group: 'Global', keyOnly: true },
  { id: 'scroll-down', keys: ['s'], label: 'Scroll down', group: 'Global', keyOnly: true },
  { id: 'reveal', keys: ['b'], label: 'Show or blur blurred ratings', group: 'Global' },
  { id: 'private-session', keys: ['shift+m'], label: 'Private session', group: 'Global' },
  { id: 'data-saver', keys: ['shift+s'], label: 'Data saver', group: 'Global' },
  { id: 'palette', keys: ['mod+k'], label: 'Command palette', group: 'Global' },
  { id: 'sheet', keys: ['?'], label: 'Keyboard shortcuts', group: 'Global' },
  { id: 'submit', keys: ['mod+Enter'], label: 'Submit the form', group: 'Global', keyOnly: true },
  { id: 'close', keys: ['Escape'], label: 'Close, or go back', group: 'Global', keyOnly: true },

  { id: 'go-gallery', keys: ['g g'], label: 'Gallery', group: 'Go to' },
  { id: 'go-pools', keys: ['g p'], label: 'Pools', group: 'Go to' },
  { id: 'go-recents', keys: ['g r'], label: 'Recents', group: 'Go to' },
  { id: 'go-favorites', keys: ['g f'], label: 'Favorites', group: 'Go to' },
  { id: 'go-albums', keys: ['g a'], label: 'Albums', group: 'Go to' },
  { id: 'go-account', keys: ['g m'], label: 'Account', group: 'Go to' },
  { id: 'go-preferences', keys: ['g s'], label: 'Preferences', group: 'Go to' },
  { id: 'go-feed', keys: ['g Digit0'], label: 'Feed', group: 'Go to' },
  { id: 'go-pin', keys: ['g digit'], label: 'Pinned search', group: 'Go to', keyOnly: true },

  { id: 'grid-previous', keys: ['a'], label: 'Previous page', group: 'Grid' },
  { id: 'grid-next', keys: ['d'], label: 'Next page', group: 'Grid' },
  { id: 'grid-enter', keys: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'], label: 'Focus a post, then move between posts', group: 'Grid', keyOnly: true },
  { id: 'grid-ends', keys: ['Home', 'End'], label: 'First or last loaded post', group: 'Grid', keyOnly: true },
  { id: 'grid-screen', keys: ['PageUp', 'PageDown'], label: 'Post one screen up or down', group: 'Grid', keyOnly: true },
  { id: 'grid-random', keys: ['r'], label: 'Random post', group: 'Grid' },
  { id: 'grid-more-columns', keys: ['Minus'], label: 'Smaller previews', group: 'Grid' },
  { id: 'grid-fewer-columns', keys: ['Equal'], label: 'Larger previews', group: 'Grid' },
  { id: 'grid-board-previous', keys: ['BracketLeft'], label: 'Previous board', group: 'Grid' },
  { id: 'grid-board-next', keys: ['BracketRight'], label: 'Next board', group: 'Grid' },
  { id: 'grid-pin-run', keys: ['digit'], label: 'Run pinned search', group: 'Grid', keyOnly: true },
  { id: 'grid-pin', keys: ['p'], label: 'Pin or unpin this search', group: 'Grid' },
  { id: 'grid-favorite', keys: ['f'], label: 'Favorite the post under the pointer or focused', group: 'Grid', keyOnly: true },
  { id: 'grid-unfavorite', keys: ['shift+f'], label: 'Unfavorite the post under the pointer or focused', group: 'Grid', keyOnly: true },

  { id: 'album-link', keys: ['l'], label: 'Copy the album’s share link', group: 'Album' },

  { id: 'post-previous', keys: ['a', 'ArrowLeft'], label: 'Previous post', group: 'Post' },
  { id: 'post-next', keys: ['d', 'ArrowRight'], label: 'Next post', group: 'Post' },
  { id: 'post-pan', keys: ['ArrowUp', 'ArrowDown'], label: 'Pan the zoomed image', group: 'Post', keyOnly: true },
  { id: 'post-favorite', keys: ['f'], label: 'Favorite', group: 'Post' },
  { id: 'post-unfavorite', keys: ['shift+f'], label: 'Unfavorite', group: 'Post' },
  { id: 'post-album', keys: ['p'], label: 'Add to album', group: 'Post' },
  { id: 'post-album-index', keys: ['digit'], label: 'Add to album by number', group: 'Post', keyOnly: true },
  { id: 'post-album-remove', keys: ['shift+p'], label: 'Remove from this album', group: 'Post' },
  { id: 'post-native', keys: ['z'], label: 'Fit or full size', group: 'Post' },
  { id: 'post-find-notes', keys: ['shift+n'], label: 'Find in notes', group: 'Post' },
  { id: 'post-notes', keys: ['n'], label: 'Show notes, open the first note, or hide notes', group: 'Post' },
  { id: 'post-original', keys: ['v'], label: 'Sample or original file', group: 'Post' },
  { id: 'post-zoom-in', keys: ['Equal'], label: 'Zoom in', group: 'Post' },
  { id: 'post-zoom-out', keys: ['Minus'], label: 'Zoom out', group: 'Post' },
  { id: 'post-fit', keys: ['Digit0'], label: 'Fit image', group: 'Post' },
  { id: 'post-play', keys: ['k', 'Space'], label: 'Play or pause the video', group: 'Post' },
  { id: 'post-mute', keys: ['m'], label: 'Mute or unmute the video', group: 'Post' },
  { id: 'post-info', keys: ['i'], label: 'Post information', group: 'Post' },
  { id: 'post-tags', keys: ['t'], label: 'Go to tags', group: 'Post' },
  { id: 'post-link', keys: ['l'], label: 'Share or copy the link', group: 'Post' },
  { id: 'post-copy', keys: ['mod+c'], label: 'Copy the image', group: 'Post' },
  { id: 'post-similar', keys: [], label: 'Find similar', group: 'Post' },
  { id: 'post-avatar', keys: [], label: 'Use as profile picture', group: 'Post' },
  { id: 'post-source', keys: ['o'], label: 'Open the original source', group: 'Post' },
  { id: 'post-board', keys: ['shift+o'], label: 'Open on the board', group: 'Post' },

  { id: 'search-tags', keys: ['ArrowDown'], label: 'From an empty field: the added tags (↑ in the phone dock)', group: 'Search', keyOnly: true },
  { id: 'search-run', keys: ['mod+Enter'], label: 'Search and go to the results', group: 'Search', keyOnly: true },
  { id: 'search-remove', keys: ['Delete', 'Backspace'], label: 'Remove the focused tag', group: 'Search', keyOnly: true },
  { id: 'search-exclude', keys: ['e'], label: 'Exclude or include the focused tag', group: 'Search', keyOnly: true },
  { id: 'search-edit', keys: ['Enter'], label: 'Edit the focused tag', group: 'Search', keyOnly: true },

  { id: 'pins-unpin', keys: ['shift+d'], label: 'Unpin the focused pin', group: 'Pins', keyOnly: true }
]

// Only store differences. A missing entry follows future changes to the defaults.
export const overrides = useLocalStorage<Record<string, string[]>>('tanaka-shortcuts', {})
export function assigned(entry: ShortcutEntry) {
  return overrides.value[entry.id] ?? entry.keys
}

export const catalog: ShortcutEntry[] = defaults.map(entry => ({
  ...entry,
  get keys() {
    if (!controls.value.keyboard) return []
    if (controls.value.singleKeys) return assigned(entry)
    return assigned(entry).filter(key => {
      const first = key.split(' ')[0]
      return first.includes('+') || (first.length > 1 && first !== 'digit' && first !== 'Space' && !(first in codeKeys))
    })
  }
}))

const byId = new Map(catalog.map((entry) => [entry.id, entry]))
export function shortcut(id: string) {
  const entry = byId.get(id)
  if (!entry) throw new Error(`Unknown shortcut ${id}`)
  return entry
}

export const apple = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)

// --- Labels -----------------------------------------------------------------

const keyNames: Record<string, string> = {
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
  Enter: 'Enter', Escape: 'Esc', Home: 'Home', End: 'End', PageUp: 'Page Up', PageDown: 'Page Down',
  Delete: 'Delete', Backspace: 'Backspace', Space: 'Space',
  Digit0: '0', Minus: '−', Equal: '+', BracketLeft: '[', BracketRight: ']', digit: '1–9'
}

/** One keycap per part: "shift+f" → ["⇧", "F"], "g p" → ["G", "P"]. */
export function keyCaps(key: string) {
  return key.split(' ').flatMap((stroke) => stroke.split('+').map((part) => {
    if (part === 'mod') return apple ? '⌘' : 'Ctrl'
    if (part === 'shift') return apple ? '⇧' : 'Shift'
    if (part === 'alt') return apple ? '⌥' : 'Alt'
    if (/^Digit[0-9]$/.test(part)) return part.slice(-1)
    return keyNames[part] ?? part.toUpperCase()
  }))
}

export function keyLabel(key: string) {
  return keyCaps(key).join(apple && !key.includes(' ') ? '' : ' ')
}

/** A control title with its key: "Favorite (F)". */
export function titled(label: string, id: string) {
  const key = shortcut(id).keys[0]
  return key && controls.value.hints ? `${label} (${keyLabel(key)})` : label
}

/** The `aria-keyshortcuts` value of a catalog entry. */
export function ariaKeys(id: string) {
  return shortcut(id).keys.filter((key) => !key.includes('digit')).map((key) => key.split(' ').map((stroke) => stroke.split('+').map((part) => {
    if (part === 'mod') return apple ? 'Meta' : 'Control'
    if (part === 'shift') return 'Shift'
    if (part === 'alt') return 'Alt'
    if (part === 'Minus') return '-'
    if (part === 'Equal') return '='
    if (/^Digit[0-9]$/.test(part)) return part.slice(-1)
    if (part === 'BracketLeft') return '['
    if (part === 'BracketRight') return ']'
    return part.length === 1 ? part.toUpperCase() : part
  }).join('+')).join(' ')).join(' ')
}

// --- Announcements --------------------------------------------------------

/** How long an announcement's toast stays. */
export const announceFor = 2600
export const announcement = ref('')
let announceTimer: ReturnType<typeof setTimeout> | undefined
/** Reads a short message in the polite live region, and shows it as a toast. */
export function announce(message: string) {
  announcement.value = ''
  clearTimeout(announceTimer)
  // A changed text is read again even when it repeats.
  announceTimer = setTimeout(() => {
    announcement.value = message
    announceTimer = setTimeout(() => { announcement.value = '' }, announceFor)
  }, 40)
}

// --- Bindings -------------------------------------------------------------

export type ShortcutHandler = (event: KeyboardEvent, digit?: number) => void | boolean | Promise<unknown>
interface Binding {
  id: string
  run: ShortcutHandler
  when?: () => boolean
  inFields?: boolean
  owner: symbol
}

const bindings = shallowRef<Binding[]>([])
/** The catalog entries bound right now, for the palette and the sheet. */
export const activeIds = computed(() => new Set(bindings.value.filter((binding) => binding.when?.() ?? true).map((binding) => binding.id)))

export interface BindOptions {
  when?: () => boolean
  /** Also handle the key while focus is in a text field. */
  inFields?: boolean
}
type BindingMap = Record<string, ShortcutHandler | ({ run: ShortcutHandler } & BindOptions)>

/**
 * Binds handlers while the component is on screen: mounted and, inside
 * KeepAlive, active. Later bindings take precedence over earlier ones.
 */
export function useShortcuts(map: BindingMap, options: BindOptions = {}) {
  const owner = Symbol('shortcuts')
  let bound = false
  const add = () => {
    if (bound) return
    bound = true
    bindings.value = [...bindings.value, ...Object.entries(map).map(([id, value]) => {
      shortcut(id)
      const binding = typeof value === 'function' ? { run: value } : value
      return { id, owner, run: binding.run, when: binding.when ?? options.when, inFields: binding.inFields ?? options.inFields }
    })]
  }
  const remove = () => {
    if (!bound) return
    bound = false
    bindings.value = bindings.value.filter((binding) => binding.owner !== owner)
  }
  onMounted(add)
  onActivated(add)
  onDeactivated(remove)
  onUnmounted(remove)
}

/** Runs a bound catalog entry, as the palette and the sheet do. */
export function runShortcut(id: string, digit?: number) {
  const binding = [...bindings.value].reverse().find((item) => item.id === id && (item.when?.() ?? true))
  if (!binding) return false
  void binding.run(new KeyboardEvent('keydown'), digit)
  return true
}

// --- Matching -------------------------------------------------------------

const digitKeys = Object.fromEntries(Array.from({ length: 9 }, (_, i) => ['Digit' + (i + 1), ['Digit' + (i + 1)]]))
const codeKeys: Record<string, string[]> = {
  ...digitKeys,
  Digit0: ['Digit0', 'Numpad0'],
  Minus: ['Minus', 'NumpadSubtract'],
  Equal: ['Equal', 'NumpadAdd'],
  BracketLeft: ['BracketLeft'],
  BracketRight: ['BracketRight']
}

// Some virtual keyboards and automation send no code; their key stands in.
const codeFallback: Record<string, string[]> = {
  Digit0: ['0'], Minus: ['-'], Equal: ['=', '+'], BracketLeft: ['['], BracketRight: [']']
}

/** Record the same physical punctuation and layout-aware letters we match. */
export function recordedStroke(event: KeyboardEvent) {
  if (event.isComposing || ['Dead', 'Unidentified', 'Tab', 'Escape'].includes(event.key) ||
      (apple ? event.ctrlKey : event.metaKey)) return
  const physical = Object.keys(codeKeys).find(name => codeKeys[name].includes(event.code))
  const key = physical ?? (event.key === ' ' ? 'Space' : event.key === '+' ? 'Equal' :
    event.key.length === 1 ? event.key.toLowerCase() : event.key)
  const shift = event.shiftKey && key !== 'Equal' && (key.length !== 1 || /[a-z]/.test(key))
  return [modifierPressed(event) && 'mod', event.altKey && 'alt', shift && 'shift', key].filter(Boolean).join('+')
}

// A shorter binding also conflicts with a sequence starting with it.
export function overlaps(a: string, b: string) {
  const left = a.split(' ')
  const right = b.split(' ')
  const numberKey = /^(shift\+)?(Digit)?[1-9]$/
  return left.slice(0, right.length).every((part, i) => part === right[i]
    || (part === 'digit' && numberKey.test(right[i])) || (right[i] === 'digit' && numberKey.test(part)))
}

function modifierPressed(event: KeyboardEvent) {
  return apple ? event.metaKey : event.ctrlKey
}

/** Whether one stroke ("shift+f", "mod+k", "digit") matches; a digit returns its number. */
function strokeMatches(stroke: string, event: KeyboardEvent): number | boolean {
  const parts = stroke.split('+')
  const key = parts.pop()!
  const wantsMod = parts.includes('mod')
  const wantsShift = parts.includes('shift')
  const wantsAlt = parts.includes('alt')
  if (modifierPressed(event) !== wantsMod || event.altKey !== wantsAlt) return false
  // The other platform modifier never belongs to a shortcut.
  if (apple ? event.ctrlKey : event.metaKey) return false
  if (key === 'Space') return event.key === ' ' && event.shiftKey === wantsShift
  if (key === 'digit') {
    const match = /^Digit([1-9])$/.exec(event.code) ?? (!event.code ? /^([1-9])$/.exec(event.key) : null)
    return match ? Number(match[1]) : false
  }
  if (Object.hasOwn(codeKeys, key)) {
    const physical = event.code ? codeKeys[key].includes(event.code) : (codeFallback[key]?.includes(event.key) ?? key === 'Digit' + event.key)
    return physical && (wantsShift === event.shiftKey || key === 'Equal')
  }
  if (/^[a-z]$/.test(key)) return event.key.toLowerCase() === key && event.shiftKey === wantsShift
  if (key.length === 1) return event.key.toLowerCase() === key
  return event.key === key && event.shiftKey === wantsShift
}

export function inField(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || Boolean(target.closest('input, textarea, select'))
}

/** Pauses shortcuts while a surface such as the palette owns the keyboard. */
export const suspended = ref(0)
/** The pending sequence's first stroke ("g"), while it waits for the next. */
export const pendingSequence = ref<string>()
/** Whether the Go to hint shows: after a pause in a pending sequence. */
export const sequenceHint = ref(false)
let hintTimer: ReturnType<typeof setTimeout> | undefined

let expiry: ReturnType<typeof setTimeout> | undefined

export function cancelSequence() {
  clearTimeout(expiry)
  clearTimeout(hintTimer)
  pendingSequence.value = undefined
  sequenceHint.value = false
}

function startSequence(first: string) {
  cancelSequence()
  pendingSequence.value = first
  expiry = setTimeout(cancelSequence, sequenceDelay.value)
  if (!controls.value.hints) return
  hintTimer = setTimeout(() => { if (pendingSequence.value) sequenceHint.value = true }, 400)
}

/** Asks the shortcut layer to open the palette or the shortcut sheet. */
export const paletteRequest = ref<'palette' | 'sheet'>()

/** The last input method, so focus moves only for keyboard navigation. */
export const lastInput = ref<'keyboard' | 'pointer'>('pointer')

function handle(event: KeyboardEvent) {
  if (event.isComposing || event.key === 'Dead' || event.defaultPrevented) return
  if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return
  if (suspended.value || !controls.value.keyboard) return
  if (!pendingSequence.value && event.target instanceof Element && event.target.closest('button, a, [role=radio]') &&
      (event.key === ' ' || event.key === 'Enter') && !event.ctrlKey && !event.metaKey && !event.altKey) return
  const field = inField(event.target)
  const live = [...bindings.value].reverse().filter((binding) => (!field || binding.inFields) && (binding.when?.() ?? true))

  const first = pendingSequence.value
  if (first) {
    if (field) {
      cancelSequence()
      return
    }
    if (event.repeat) {
      event.preventDefault()
      return
    }
    cancelSequence()
    if (event.key === 'Escape') {
      event.preventDefault()
      return
    }
    for (const binding of live) {
      for (const key of shortcut(binding.id).keys) {
        const [start, next] = key.split(' ')
        if (start !== first || !next) continue
        const matched = strokeMatches(next, event)
        if (matched === false) continue
        event.preventDefault()
        void binding.run(event, typeof matched === 'number' ? matched : undefined)
        return
      }
    }
    // Space or the palette key turns the Go to hint into the full palette.
    if (event.key === ' ' || shortcut('palette').keys.some(key => strokeMatches(key, event) !== false)) paletteRequest.value = 'palette'
    // Any other key ends the sequence without acting.
    event.preventDefault()
    return
  }

  for (const binding of live) {
    for (const key of shortcut(binding.id).keys) {
      const [start, next] = key.split(' ')
      const matched = strokeMatches(start, event)
      if (matched === false) continue
      if (next) {
        event.preventDefault()
        startSequence(start)
        return
      }
      const result = binding.run(event, typeof matched === 'number' ? matched : undefined)
      // A handler returns false to leave the key to the browser.
      if (result === false) continue
      event.preventDefault()
      return
    }
  }
}

let installed = false
export function installShortcuts() {
  if (installed) return
  installed = true
  window.addEventListener('keydown', (event) => {
    if (!['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) lastInput.value = 'keyboard'
    handle(event)
  })
  window.addEventListener('pointerdown', () => {
    lastInput.value = 'pointer'
    cancelSequence()
  }, { capture: true, passive: true })
  window.addEventListener('blur', cancelSequence)
}

// --- Focus helpers --------------------------------------------------------

/** Focuses an element without scrolling the page, and keeps it clear of the header. */
export function focusQuietly(element: HTMLElement | null | undefined) {
  if (!element) return false
  element.focus({ preventScroll: true })
  element.scrollIntoView({ block: 'nearest' })
  return document.activeElement === element
}

export function nothingFocused() {
  const active = document.activeElement
  return !active || active === document.body || active === document.documentElement
}

export { reduceMotion as reducedMotion } from '@/modules/interfaceSettings'
