<script setup lang="ts">
import { cssEase } from '@/modules/motion'
import { controls, holdDelay } from '@/modules/controls'
import { preferences, reduceMotion } from '@/modules/interfaceSettings'
import { computed, nextTick, onActivated, onDeactivated, onMounted, onUnmounted, ref, shallowReactive, useId, watch } from 'vue'
import { useEventListener, useResizeObserver } from '@vueuse/core'
import { useRoute, useRouter } from 'vue-router'
import { Fidelity } from '@/types/common'
import type { CollectionAxis } from './gallery/collectionAxis'
import { anchorOffset } from '@/modules/galleryAnchor'
import { tileLift, applyTileLiftShift, activeGrid, columnRange, masonry, sizeForColumns, visibleTiles, type GalleryEntry, type GalleryPosition, type Placement, type Tile } from '@/modules/galleryLayout'
import { activePostTransition, focusResults, galleryHandoff, gallerySequence, plainClick, transitionPost } from '@/modules/galleryNavigation'
import { postBoard } from '@/modules/boards'
import { useGalleryLayout } from '@/modules/galleryLayout'
import { syncsFavorites } from '@/modules/boardAccounts'
import { enqueueFavorite } from '@/modules/outbox'
import { isFavorite } from '@/modules/accountMirror'
import { postTags } from '@/modules/favoriteSearch'
import { announce, nothingFocused, useShortcuts } from '@/modules/shortcuts'
import { useAuthStore } from '@/stores/auth'
import { shownBlurredRatings } from '@/modules/preferences'
import { usePostPeek, type PeekTarget } from '@/modules/postPeek'

const props = withDefaults(defineProps<{
  collection?: CollectionAxis
  marginBookmarks?: boolean
  edgeToEdge?: boolean
  selecting?: boolean
  removeFromAlbum?: (key: string) => (() => void) | undefined
  pool?: { id: number; title: string }
  entries: GalleryEntry[]; gap: number; board?: string; restore?: GalleryPosition; label?: string
  /** Whether the entries begin at the start of the results, with nothing earlier to load. */
  start?: boolean
  /** Whether every result is loaded, so nothing more can come. */
  complete?: boolean
  /** Whether the entries come in numbered pages, which `a` and `d` step through. */
  paged?: boolean
  /** Optional reverse-search similarity percentage (0–100) for a post. */
  matchFor?: (post: GalleryEntry['post']) => number | undefined
}>(), { start: true, complete: false, paged: false })
const slots = defineSlots<{
  overlay?: (props: { entry: Tile }) => unknown
  markers?: (props: {
    marginHold?: { x: number; y: number }
    failedPictures: WeakSet<Tile['post']>
    hoveredPost?: number
    highlightPost: (index?: number) => void
    revealPost: (board: string, id: number, position?: Pick<GalleryPosition, 'offset' | 'within'>, smooth?: boolean) => boolean
    all: Tile[]
    screen: Tile[]
    height: number
    viewport: { top: number; height: number }
    header: number
    moving: boolean
  }) => unknown
}>()
const size = defineModel<number>('size', { required: true })
const square = defineModel<boolean>('square', { required: true })
const emit = defineEmits<{ position: [GalleryPosition]; more: []; earlier: []; restored: [] }>()
const route = useRoute()
const router = useRouter()
const grid = ref<HTMLElement>()
const width = ref(0)
const viewport = ref({ top: 0, height: window.innerHeight })
const screenWidth = ref(window.innerWidth)
const focused = ref<number>()
// The tile the grid's one Tab stop goes to: the last one focused or opened
// while it is on screen, otherwise the first post at the top of the visible
// grid. Kept by key, as posts arriving above shift the indexes.
const rememberedKey = ref<string>()
const uid = useId()
const auth = useAuthStore()
const { columns: columnCount, range: columnRangeNow, setColumns } = useGalleryLayout()
let placement: Placement | undefined
// Page 1 is the start even when a cursor query cannot yet rule out newer posts.
const atStart = computed(() => props.start || (props.entries[0]?.page ?? 1) <= 1)
// Keep the cached page's last placement without rebuilding it on every
// shared size change. Rejoin the current settings when it comes back.
const suspended = ref(false)
// A gesture owns its intermediate layouts. Only release updates the shared
// preference. The computed size stays equal when the parent echoes it back.
const previewSize = ref<number>()
const layoutSize = computed(() => previewSize.value ?? size.value)
const maxTileHeight = computed(() => {
  const chrome = screenWidth.value > 1024 ? 84 + 32 : 104
  return Math.max(240, viewport.value.height - chrome)
})
const layout = computed<ReturnType<typeof masonry>>((previous) => {
  if (suspended.value && previous) return previous
  const next = masonry(props.entries, width.value, layoutSize.value, props.gap, square.value, tileKey, placement, atStart.value, maxTileHeight.value)
  placement = next.placement
  return next
})

// While the column count moves, the grid scales its current layout around the
// point under the fingers (or the middle of the screen for the slider), so no
// tile changes place mid-gesture. Stepping to the next count and releasing
// lay the grid out again: the tile under the fingers stays where it is drawn
// and the others glide from there to their new places. Script draws every
// frame of the gesture and the glides, from one clock, so a glide always
// starts exactly where the tiles are on screen.
const liveColumns = ref<number>()
const focal = ref<{ x: number; y: number }>()
// Without fingers to follow (the slider, the keyboard) the grid grows from
// the top left of its visible part, below the fixed desktop header, and keeps
// the first post on that line in place: a grid whose start is on screen stays
// put, and further down the reader keeps the post they reached.
function centre() {
  const header = window.innerWidth > 1024 ? 84 : 0
  return { x: 0, y: Math.max(0, Math.min(layout.value.height, viewport.value.top + header)) }
}
const zoom = computed(() => {
  const live = liveColumns.value
  const current = layout.value.tiles[0]?.width
  if (live === undefined || !width.value || !current) return undefined
  return { scale: (width.value - props.gap * (live - 1)) / live / current, ...(focal.value ?? centre()) }
})
interface Box { x: number; y: number; width: number; height: number }
const floating = ref<ReturnType<typeof captureAnchor>>()
const glide = ref<{ from: Map<string, Box>; start: number; duration: number; returning?: string; returnTime: number }>()
// A rebase can move the slot to an edge column mid-transition. Keep the
// original hover pivot until the picture has finished settling.
const liftedOrigin = ref('50%')
const liftedKey = computed(() => floating.value?.key ?? glide.value?.returning)
const clock = ref(0)
// The grid keeps its height while the count moves, so a shorter layout does
// not cut the page under the reader and pull the scroll position with it.
const held = ref(0)
// Posts from All boards and from albums name their board, since IDs repeat
// across boards.
function entryBoard(entry: GalleryEntry) {
  return entry.board ?? postBoard(entry.post)
}
function tileKey(entry: GalleryEntry) {
  const source = entryBoard(entry)
  return source ? `${source}:${entry.post.id}` : String(entry.post.id)
}
const tileByKey = computed(() => new Map(layout.value.tiles.map((tile) => [tileKey(tile), tile])))
function headerHeight() {
  return window.innerWidth > 1024 ? 84 : 0
}
const roving = computed(() => {
  const all = layout.value.tiles
  if (!all.length) return undefined
  if (focused.value !== undefined && all[focused.value]) return focused.value
  const { top, height } = viewport.value
  const line = Math.max(0, top + headerHeight())
  const remembered = rememberedKey.value === undefined ? undefined : tileByKey.value.get(rememberedKey.value)
  if (remembered && remembered.top + remembered.height > line && remembered.top < top + height) return remembered.index
  return readingTileAt(line)?.index ?? all[0].index
})
/** The first post in reading order that a line across the grid crosses, or else the first below it. */
function readingTileAt(line: number) {
  const near = visibleTiles(layout.value.columns, line, line + Math.max(200, viewport.value.height))
  const below = near.filter((tile) => tile.top + tile.height > line)
  const crossing = below.filter((tile) => tile.top <= line)
  return (crossing.length ? crossing : below).reduce<Tile | undefined>((best, tile) => !best || tile.index < best.index ? tile : best, undefined)
}
const tiles = computed(() => {
  if (!width.value) return []
  const { top, height } = viewport.value
  let from = top - 480
  let to = top + height + 600
  const scaled = zoom.value
  if (scaled) {
    from = scaled.y + (from - scaled.y) / scaled.scale
    to = scaled.y + (to - scaled.y) / scaled.scale
  }
  const screen = visibleTiles(layout.value.columns, from, to)
  for (const key of glide.value?.from.keys() ?? []) {
    const tile = tileByKey.value.get(key)
    if (tile && !screen.includes(tile)) screen.push(tile)
  }
  const anchor = activePostTransition.value === undefined ? undefined : tileByKey.value.get(galleryHandoff.value?.tileKey ?? String(activePostTransition.value))
  const retained = focused.value === undefined ? undefined : layout.value.tiles[focused.value]
  const lifted = liftedKey.value ? tileByKey.value.get(liftedKey.value) : undefined
  for (const tile of [anchor, retained, lifted]) if (tile && !screen.includes(tile)) screen.push(tile)
  return screen.sort((a, b) => a.index - b.index)
})

let frame = 0
const lift = computed(() => tileLift(layout.value.tiles[0]?.width, screenWidth.value))
let enabled = true
let activeLiftEl: HTMLElement | undefined
function measure() {
  if (!grid.value || !enabled) return
  const rect = grid.value.getBoundingClientRect()
  const height = window.innerHeight
  const top = -rect.top
  const previousTop = viewport.value.top
  width.value = rect.width
  screenWidth.value = window.innerWidth
  viewport.value = { top, height }
  if (activeLiftEl && activeLiftEl.isConnected && activeLiftEl.matches(':hover, :focus-visible, .from-margin')) {
    applyTileLiftShift(activeLiftEl, grid.value)
  }
  if (props.restore || top + height <= 0 || !layout.value.tiles.length) return
  const scan = Math.max(0, top + (window.innerWidth > 1024 ? 84 : 1))
  const visible = visibleTiles(layout.value.columns, scan, scan + props.gap)
  const leading = visible.reduce<Tile | undefined>((best, tile) => !best || tile.top > best.top ? tile : best, undefined)
  if (leading) emit('position', { id: leading.post.id, page: leading.page, offset: Math.round(rect.top + leading.top) })
  if (top < previousTop - 1 && top < height * 0.6) emit('earlier')
  else if (rect.top + layout.value.height < height * 1.65) emit('more')
}

function queueMeasure() {
  if (frame || !enabled) return
  frame = requestAnimationFrame(() => {
    frame = 0
    measure()
  })
}

useEventListener(window, 'scroll', queueMeasure, { passive: true })
useEventListener(window, 'resize', queueMeasure, { passive: true })
useEventListener(window, 'tanaka-gallery-restored', measure)
useResizeObserver(grid, queueMeasure)
const resizeGrid = {
  width: () => width.value,
  length: () => props.entries.length,
  live: () => liveColumns.value,
  preview(value: number | undefined) {
    if (value !== undefined) previewColumns(value)
    // Returning to the original slider step skips Vue's model setter.
    else if (resizeAnchor || previewFrame || liveColumns.value !== undefined) void settleTo(columnCount.value)
  },
  settle: settleTo
}
let generation = 0
let reactivating = false
function activateGrid() {
  enabled = true
  if (suspended.value) {
    // The router restores this page. Its old viewport cannot anchor the new layout.
    reactivating = true
    suspended.value = false
    void nextTick(() => { reactivating = false })
  }
  activeGrid.value = resizeGrid
  queueMeasure()
}
onMounted(activateGrid)
onActivated(() => {
  activateGrid()
  const handoff = galleryHandoff.value
  if (handoff?.returnTo === route.fullPath) rememberedKey.value = handoff.tileKey
  if (handoff?.fromKeyboard && handoff.returnTo === route.fullPath) {
    requestAnimationFrame(() => {
      if (!enabled) return
      measure()
      const tile = tileByKey.value.get(handoff.tileKey)
      if (tile) {
        focused.value = tile.index
        void nextTick(() => grid.value?.querySelector<HTMLElement>(`[data-tile="${tile.index}"]`)?.focus({ preventScroll: true }))
      }
    })
  }
})
function deactivateGrid() {
  enabled = false
  suspended.value = true
  generation++
  if (activeGrid.value === resizeGrid) {
    activeGrid.value = undefined
    document.documentElement.style.overflowAnchor = ''
  }
  cancelAnimationFrame(frame)
  frame = 0
  cancelAnimationFrame(glideFrame)
  clearTimeout(releaseTimer)
  clearTimeout(trackpadTimer)
  pinch = undefined
  trackpad = undefined
  gesture = undefined
  skipTap = 0
  cancelPreview()
  previewSize.value = undefined
  resizeAnchor = undefined
  floating.value = undefined
  liveColumns.value = undefined
  focal.value = undefined
  glide.value = undefined
  held.value = 0
  anchored = rebasing = false
  pendingPage = undefined
}
onDeactivated(() => {
  peek.dismiss()
  focused.value = undefined
  deactivateGrid()
})
onUnmounted(deactivateGrid)

let anchored = false
watch([layout, () => props.restore], ([next, restore], [previous]) => {
  if (!enabled || activeGrid.value !== resizeGrid) return
  const { top } = viewport.value
  if (anchored) {
    // A settling count keeps its own anchor.
    anchored = false
  } else if (restore && width.value && grid.value && next.tiles.length) {
    const tile = restore.board
      ? tileByKey.value.get(restore.board + ':' + restore.id) ?? tileByKey.value.get(String(restore.id))
      : tileByKey.value.get(String(restore.id))
    if (tile) window.scrollBy(0, grid.value.getBoundingClientRect().top + tile.top - anchorOffset(restore, tile.height, headerHeight(), window.innerHeight))
    viewport.value = { ...viewport.value, top: -grid.value.getBoundingClientRect().top }
    emit('restored')
  } else if (!reactivating && width.value && previous.tiles.length && next.tiles.length) {
    // A revisited post moving to the front of Recents isn't a new page.
    // Anchoring the former first tile would scroll past the new first row.
    const prepended = !previous.placement.tiles.has(tileKey(next.tiles[0])) && tileByKey.value.has(tileKey(previous.tiles[0]))
    const resized = top > 0 && (next.columns.length !== previous.columns.length || next.tiles[0].height !== previous.tiles[0].height)
    const anchor = (prepended || resized) && (visibleTiles(previous.columns, Math.max(0, top), Math.max(0, top) + 60)[0] ?? previous.tiles[0])
    const after = anchor && tileByKey.value.get(tileKey(anchor))
    if (after) {
      const shift = after.top - anchor.top
      window.scrollBy(0, shift)
      viewport.value = { ...viewport.value, top: top + shift }
    }
  }
  queueMeasure()
}, { flush: 'post' })

function postLocation(tile: Tile) {
  const board = entryBoard(tile) ?? props.board ?? ''
  // Only the posts gallery passes its search on to the post.
  return { name: 'post', params: { board, id: tile.post.id }, query: route.name === 'posts' ? route.query : undefined }
}

let skipTap = 0
async function openPost(event: MouseEvent, tile: Tile, resume = false) {
  if (!plainClick(event)) return
  event.preventDefault()
  if (event instanceof PointerEvent && event.pointerType === 'touch' && performance.now() < skipTap) return
  rememberedKey.value = tileKey(tile)
  publishSequence()
  const returnTop = resume ? gallerySequence.value?.scrollTopFor(tileKey(tile)) : undefined
  galleryHandoff.value = {
    post: tile.post, board: postLocation(tile).params.board, tileKey: tileKey(tile), returnTo: route.fullPath,
    fromKeyboard: event.detail === 0, scrollTop: returnTop ?? window.scrollY
  }
  activePostTransition.value = resume ? undefined : tile.post.id
  await nextTick()
  void transitionPost(() => router.push(postLocation(tile))).catch(() => {})
}

// Arrows move to the nearest tile in their direction, Home and End to the
// first and last loaded post, Page Up and Down a screen away. Tab leaves the
// grid: it is one stop in the Tab order.
function moveFocus(event: KeyboardEvent, tile: Tile) {
  if (event.altKey || event.ctrlKey || event.metaKey) return
  const axis = {
    ArrowDown: [0, 1], ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowLeft: [-1, 0]
  }[event.key]
  const all = layout.value.tiles
  let target: Tile | undefined
  if (axis) target = nearestTile(tile, axis)
  else if (event.key === 'Home') target = all[0]
  else if (event.key === 'End') target = all[all.length - 1]
  else if (event.key === 'PageDown' || event.key === 'PageUp') {
    const reach = (viewport.value.height - headerHeight()) * (event.key === 'PageDown' ? 1 : -1)
    target = closestTo(tile.left + tile.width / 2, tile.top + tile.height / 2 + reach)
  } else return
  event.preventDefault()
  if (!target || target === tile) return
  focusTile(target)
}

function closestTo(x: number, y: number) {
  let best: Tile | undefined
  let distance = Infinity
  for (const other of layout.value.tiles) {
    const d = Math.hypot(other.left + other.width / 2 - x, other.top + other.height / 2 - y)
    if (d < distance) {
      distance = d
      best = other
    }
  }
  return best
}

/** Moves focus to a tile, scrolling it clear of the header and the bottom bar. */
function focusTile(target: Tile) {
  focused.value = target.index
  rememberedKey.value = tileKey(target)
  const box = grid.value?.getBoundingClientRect()
  const header = headerHeight()
  if (box && (box.top + target.top < header + 8 || box.top + target.top + Math.min(target.height, 120) > window.innerHeight - 80)) {
    window.scrollBy(0, box.top + target.top - header - 12)
    measure()
  }
  void nextTick(() => grid.value?.querySelector<HTMLElement>(`[data-tile="${target.index}"]`)?.focus({ preventScroll: true }))
}

function nearestTile(tile: Tile, [x, y]: number[]) {
  const centerX = tile.left + tile.width / 2
  const centerY = tile.top + tile.height / 2
  let best: Tile | undefined
  let distance = Infinity
  for (const other of layout.value.tiles) {
    const dx = other.left + other.width / 2 - centerX
    const dy = other.top + other.height / 2 - centerY
    const primary = x * dx + y * dy
    if (primary <= 1) continue
    const cost = primary + 2.5 * Math.abs(x * dy - y * dx)
    if (cost < distance) {
      distance = cost
      best = other
    }
  }
  return best
}

// Where a tile is drawn: its place in the layout scaled around the focal
// point while the count moves, or where it was drawn before the grid settled
// on a new count.
function scaledBox(tile: Tile, scaled: { scale: number; x: number; y: number }): Box {
  return {
    x: scaled.x + (tile.left - scaled.x) * scaled.scale,
    y: scaled.y + (tile.top - scaled.y) * scaled.scale,
    width: tile.width * scaled.scale,
    height: tile.height * scaled.scale
  }
}
function place(tile: Tile): Box {
  const target = zoom.value ? scaledBox(tile, zoom.value) : { x: tile.left, y: tile.top, width: tile.width, height: tile.height }
  const key = tileKey(tile)
  const grip = floating.value
  // Only move the painted box. Its masonry slot stays reserved, and the
  // held picture follows the fingers even while neighbours are gliding.
  if (grip && grip.key === key) {
    target.x = grip.x - grip.across * target.width
    target.y = grip.screenY + viewport.value.top - grip.within * target.height
    return target
  }
  const motion = glide.value
  const from = motion?.from.get(key)
  if (!motion || !from) return target
  const returning = motion.returning === key
  const duration = returning ? motion.returnTime : motion.duration
  const progress = Math.min(1, Math.max(0, (clock.value - motion.start) / duration))
  const eased = returning ? returnEase(progress) : 1 - (1 - progress) ** 3
  const mix = (a: number, b: number) => a + (b - a) * eased
  return { x: mix(from.x, target.x), y: mix(from.y, target.y), width: mix(from.width, target.width), height: mix(from.height, target.height) }
}

function box(tile: Tile) {
  const { x, y, width, height } = place(tile)
  return { width: width + 'px', height: height + 'px', transform: `translate(${x}px, ${y - layout.value.origin}px)` }
}

// Tiles take their place through variables so CSS can compose the hover
// lift into the same transform: translate first, then scale in the tile's own
// space, around its own centre. Their offset is measured from the layout's
// origin, which moves down when posts arrive above, so the tiles already
// there keep their transform and do not animate.
function position(tile: Tile) {
  const { x, y, width, height } = place(tile)
  return {
    width: width + 'px',
    height: height + 'px',
    '--tile-x': x + 'px',
    '--tile-y': y - layout.value.origin + 'px',
    '--tile-lift-origin': liftedKey.value === tileKey(tile) ? liftedOrigin.value : liftOrigin(tile),
    // The picture frame takes the transition name, not the link, so the
    // post view grows from the lifted size the tile is drawn at.
    '--tile-transition-name': handsOver(tile) ? 'tanaka-post-image' : undefined
  }
}

function handsOver(tile: Tile) {
  return activePostTransition.value === tile.post.id &&
    (!entryBoard(tile) || galleryHandoff.value?.tileKey === tileKey(tile))
}

// Tiles at the sides of the grid grow inward from their outer edge, so a
// lifted tile in the first column does not spill over the search panel or
// one in the last column past the window.
function liftOrigin(tile: Tile) {
  const first = tile.left < 1
  const last = tile.left + tile.width > width.value - 1
  return first === last ? '50%' : first ? '0%' : '100%'
}

function fingerDistance(touches: TouchList) {
  const x = touches[0].clientX - touches[1].clientX
  const y = touches[0].clientY - touches[1].clientY
  return { distance: Math.hypot(x, y), vertical: Math.abs(x) <= Math.abs(y) * 0.4 }
}

let pinch: { distance: number; vertical: boolean; columns: number } | undefined
function startPinch(event: TouchEvent) {
  startHold(event)
  if (event.touches.length === 1 && !pinch) skipTap = 0
  if (event.touches.length !== 2 || !grid.value) return
  const start = fingerDistance(event.touches)
  if (start.distance < 12) return
  if (start.vertical && !controls.value.reshape) start.vertical = false
  if (!start.vertical && !controls.value.resize) return
  const rect = grid.value.getBoundingClientRect()
  focal.value = {
    x: (event.touches[0].clientX + event.touches[1].clientX) / 2 - rect.left,
    y: (event.touches[0].clientY + event.touches[1].clientY) / 2 - rect.top
  }
  pinch = { ...start, columns: layout.value.columns.length }
  skipTap = Infinity
}

function movePinch(event: TouchEvent) {
  moveHold(event)
  if (event.touches.length !== 2 || !pinch) return
  if (event.cancelable) event.preventDefault()
  const { distance } = fingerDistance(event.touches)
  const scale = distance / pinch.distance
  if (pinch.vertical) reshape(scale)
  else {
    if (!resizeAnchor) resizeAnchor = captureAnchor()
    const rect = grid.value?.getBoundingClientRect()
    if (resizeAnchor && rect) {
      resizeAnchor.x = (event.touches[0].clientX + event.touches[1].clientX) / 2 - rect.left
      resizeAnchor.screenY = (event.touches[0].clientY + event.touches[1].clientY) / 2
    }
    follow(pinch.columns / scale)
  }
}

function endPinch(event: TouchEvent) {
  if (!event.touches.length) endHold()
  if (!pinch) return
  if (!pinch.vertical) release(pinch.columns)
  else focal.value = undefined
  pinch = undefined
  skipTap = performance.now() + 350
}

function columnLimits() {
  return columnRange(width.value, props.gap, props.entries.length)
}
function follow(columns: number) {
  const { min, max } = columnLimits()
  // Past the ends the grid gives a little and springs back.
  const soft = columns < min ? min - (min - columns) * 0.25 : columns > max ? max + (columns - max) * 0.25 : columns
  previewColumns(Math.max(min - 0.3, Math.min(max + 0.3, soft)))
}
// A third of a column toward the next count is enough to reach it.
function release(from: number) {
  const live = pendingColumns ?? liveColumns.value
  if (live === undefined) {
    focal.value = undefined
    return
  }
  settleTo(live < from ? Math.floor(live + 0.3) : live > from ? Math.ceil(live - 0.3) : from)
}

// Two thirds of a column past the current count, the grid lays itself out
// for the next one while the gesture goes on, so a long pinch or slider drag
// leaves little empty and never jumps more than a step. Coming back takes as
// far again the other way, so trembling fingers do not flip between counts.
let rebasing = false
function checkRebase() {
  const live = liveColumns.value
  if (live === undefined || rebasing || !layout.value.tiles.length) return
  const base = layout.value.columns.length
  const { min, max } = columnLimits()
  const target = Math.max(min, Math.min(max, Math.round(live)))
  if (target !== base && Math.abs(live - base) > 0.65) void settleTo(target, true)
}
let previewFrame = 0
let pendingColumns: number | undefined
function cancelPreview() {
  cancelAnimationFrame(previewFrame)
  previewFrame = 0
  pendingColumns = undefined
}
function previewColumns(count: number) {
  if (!resizeAnchor) resizeAnchor = captureAnchor()
  pendingColumns = count
  if (previewFrame) return
  previewFrame = requestAnimationFrame(() => {
    previewFrame = 0
    if (resizeAnchor?.pinched) {
      if (liftedKey.value !== resizeAnchor.key) {
        const tile = tileByKey.value.get(resizeAnchor.key)
        if (tile) liftedOrigin.value = liftOrigin(tile)
      }
      floating.value = { ...resizeAnchor }
    }
    liveColumns.value = pendingColumns
    pendingColumns = undefined
    checkRebase()
  })
}

// Sample the design system glide on our own frame clock. The effect has
// no target and never plays, so the tile and its overlay stay in sync.
let returnCurve: Animation | undefined
function returnEase(progress: number) {
  if (progress === 0 || progress === 1) return progress
  returnCurve ??= new Animation(new KeyframeEffect(null, [], {
    duration: 1000, easing: cssEase('--ease-out-soft')
  }))
  returnCurve.currentTime = progress * 1000
  return returnCurve.effect?.getComputedTiming().progress ?? progress
}

let glideFrame = 0
function startGlide(from: Map<string, Box>, duration: number, returning?: string) {
  cancelAnimationFrame(glideFrame)
  const start = performance.now()
  // Give a long trip across the grid more time without slowing neighbours.
  const box = returning && from.get(returning)
  const slot = returning && tileByKey.value.get(returning)
  const distance = box && slot ? Math.hypot(box.x - slot.left, box.y - slot.top) : 0
  const returnTime = returning ? 300 + Math.min(240, distance * 0.35) : duration
  glide.value = { from, start, duration, returning, returnTime }
  clock.value = start
  const step = (now: number) => {
    clock.value = now
    if (now - start < returnTime) glideFrame = requestAnimationFrame(step)
    else {
      glide.value = undefined
      queueMeasure()
      if (liveColumns.value === undefined) releaseHeight()
    }
  }
  glideFrame = requestAnimationFrame(step)
}

// Once the count has settled the held height goes. If the reader is below
// the end of the shorter page, it scrolls there first.
let releaseTimer = 0
function releaseHeight() {
  clearTimeout(releaseTimer)
  const excess = held.value - layout.value.height
  if (excess <= 0) {
    held.value = 0
    return
  }
  const end = document.documentElement.scrollHeight - excess - window.innerHeight
  if (window.scrollY <= end + 1) {
    held.value = 0
    return
  }
  window.scrollTo({ top: Math.max(0, end), behavior: reduceMotion() ? 'instant' : 'smooth' })
  releaseTimer = window.setTimeout(() => { held.value = 0 }, 450)
}

// The app keeps the grid's position itself while the count moves; the
// browser's own scroll anchoring would correct the same change again.
watch(() => Boolean(zoom.value || glide.value || held.value), (busy) => {
  if (activeGrid.value !== resizeGrid) return
  document.documentElement.style.overflowAnchor = busy ? 'none' : ''
})

// Keep one post and the same fractional point on it through every column
// change, even when a glide moves another picture under the pointer.
let resizeAnchor: ReturnType<typeof captureAnchor>
function captureAnchor() {
  const drawn = tiles.value
  if (!drawn.length || !grid.value) return
  const fingers = focal.value !== undefined
  const scaled = focal.value ?? centre()
  const boxes = new Map(drawn.map(tile => [tileKey(tile), place(tile)]))
  const distance = ([, b]: [string, Box]) =>
    Math.hypot(b.x + b.width / 2 - scaled.x, b.y + b.height / 2 - scaled.y) -
    (scaled.x >= b.x && scaled.x <= b.x + b.width && scaled.y >= b.y && scaled.y <= b.y + b.height ? 1e6 : 0)
  const nearest = () => [...boxes].reduce((best, entry) => distance(entry) < distance(best) ? entry : best)
  // In reading order: the first post that the line crosses, or else the
  // first one below it.
  const reading = () => {
    const below = drawn.filter((tile) => boxes.get(tileKey(tile))!.y + boxes.get(tileKey(tile))!.height > scaled.y)
    const crossing = below.filter((tile) => boxes.get(tileKey(tile))!.y <= scaled.y)
    const tile = (crossing.length ? crossing : below).reduce<Tile | undefined>((best, tile) => !best || tile.index < best.index ? tile : best, undefined)
    return tile ? [tileKey(tile), boxes.get(tileKey(tile))!] as [string, Box] : nearest()
  }
  const [focalKey, focalBox] = fingers ? nearest() : reading()

  const within = Math.max(0, Math.min(1, (scaled.y - focalBox.y) / focalBox.height || 0))
  const screenY = grid.value.getBoundingClientRect().top + focalBox.y + within * focalBox.height
  const across = Math.max(0, Math.min(1, (scaled.x - focalBox.x) / focalBox.width || 0))
  return { key: focalKey, within, across, screenY, x: scaled.x, pinched: fingers }
}

async function settleTo(count: number, continuing = false) {
  if (!enabled || activeGrid.value !== resizeGrid) return
  const started = generation
  if (!width.value) measure()
  cancelPreview()
  const { min, max } = columnLimits()
  const target = Math.max(min, Math.min(max, count))
  const nextSize = sizeForColumns(width.value, props.gap, target)
  const anchor = resizeAnchor && tileByKey.value.has(resizeAnchor.key) ? resizeAnchor : captureAnchor()
  resizeAnchor = continuing ? anchor : undefined
  const boxes = new Map(tiles.value.map(tile => [tileKey(tile), place(tile)]))
  const gridTop = grid.value?.getBoundingClientRect().top ?? -viewport.value.top
  const returning = continuing ? undefined : floating.value?.key
  const oldHeight = layout.value.height
  anchored = nextSize !== layoutSize.value
  rebasing = true
  previewSize.value = nextSize
  if (!continuing) {
    floating.value = undefined
    focal.value = undefined
    liveColumns.value = undefined
    size.value = nextSize
  }
  // Read the same computed placement the renderer will use. Measure the
  // shift against the original screen coordinate to avoid accumulating error.
  const nextLayout = layout.value
  const next = anchor && tileByKey.value.get(anchor.key)
  const spot = anchor && next ? next.top + anchor.within * next.height : 0
  const shift = anchor && next ? Math.max(-window.scrollY, gridTop + spot - anchor.screenY) : 0
  if (continuing && anchor && next) focal.value = { x: anchor.x, y: spot }
  for (const box of boxes.values()) box.y += shift
  clearTimeout(releaseTimer)
  held.value = Math.max(held.value, oldHeight, nextLayout.height + Math.max(0, shift))
  if (!reduceMotion()) startGlide(boxes, continuing ? 200 : 280, returning)
  await nextTick()
  if (started !== generation || activeGrid.value !== resizeGrid) return
  anchored = false
  rebasing = false
  if (!continuing) previewSize.value = undefined
  window.scrollBy({ top: shift, behavior: 'instant' })
  if (reduceMotion() && !continuing) releaseHeight()
  viewport.value = { ...viewport.value, top: shift - gridTop }
  queueMeasure()
  checkRebase()
}
// Trackpad pinches resize thumbnails too: ctrl+wheel in Chrome and Firefox,
// gesture events in Safari. A trackpad reports no pinch direction, so Shift
// stands in for the vertical touch pinch: pinching in squares the tiles and
// pinching out restores their shape. A pinch that starts over the grid owns
// the whole gesture, wherever the pointer drifts, so the browser never takes
// it over and zooms the page halfway.
function reshape(scale: number) {
  if (scale > 1.18) square.value = false
  if (scale < 0.85) square.value = true
}
function gridPoint(x: number, y: number) {
  const rect = grid.value?.getBoundingClientRect()
  if (!rect || x < rect.left || x > rect.right || y < Math.max(0, rect.top) || y > Math.min(window.innerHeight, rect.bottom)) return
  return { x: x - rect.left, y: y - rect.top }
}
let pointer = { x: -1, y: -1 }
useEventListener(window, 'pointermove', (event: PointerEvent) => {
  pointer = { x: event.clientX, y: event.clientY }
}, { passive: true })

let trackpad: { from: number; shape: number } | undefined
let trackpadTimer = 0
useEventListener(window, 'wheel', (event: WheelEvent) => {
  if (!event.ctrlKey || !enabled || !controls.value.trackpad) return
  if (!trackpad) {
    const point = gridPoint(event.clientX, event.clientY)
    if (!point) return
    trackpad = { from: layout.value.columns.length, shape: 1 }
    focal.value = point
  }
  event.preventDefault()
  // Some browsers move the delta to the x axis while Shift is held.
  const delta = event.deltaY || event.deltaX
  if (event.shiftKey) {
    trackpad.shape *= Math.exp(-delta / 100)
    reshape(trackpad.shape)
    if (trackpad.shape > 1.18 || trackpad.shape < 0.85) trackpad.shape = 1
  } else {
    follow((pendingColumns ?? liveColumns.value ?? trackpad.from) * Math.exp(delta / 200))
  }
  // Wheel events have no end, so a short pause stands for lifting the fingers.
  clearTimeout(trackpadTimer)
  trackpadTimer = window.setTimeout(() => {
    const from = trackpad?.from ?? layout.value.columns.length
    trackpad = undefined
    release(from)
  }, 160)
}, { passive: false })

type Gesture = Event & { scale: number; shiftKey?: boolean; clientX?: number; clientY?: number }
let gesture: { from: number } | undefined
useEventListener(window, 'gesturestart', (event: Event) => {
  if (!enabled || !controls.value.trackpad) return
  const { clientX = pointer.x, clientY = pointer.y } = event as Gesture
  const point = gridPoint(clientX, clientY)
  if (!point) return
  event.preventDefault()
  gesture = { from: layout.value.columns.length }
  focal.value = point
})
useEventListener(window, 'gesturechange', (event: Event) => {
  if (!gesture) return
  event.preventDefault()
  const { scale, shiftKey } = event as Gesture
  if (shiftKey) reshape(scale)
  else follow(gesture.from / scale)
})
useEventListener(window, 'gestureend', (event: Event) => {
  if (!gesture) return
  event.preventDefault()
  release(gesture.from)
  gesture = undefined
})


// --- The post view's neighbours ---------------------------------------------

// Published when a post opens from this grid: the post view steps through
// these posts with a and d, and asks for the next page at the end.
function publishSequence() {
  const query = route.name === 'posts' ? { ...route.query } : undefined
  const returnTo = route.fullPath
  const gridTop = (grid.value?.getBoundingClientRect().top ?? 0) + window.scrollY
  const startTop = window.scrollY
  gallerySequence.value = {
    pool: props.pool,
    position: (board, id) => {
      const axis = props.collection
      const number = axis?.number(board, id)
      if (axis && number && number <= axis.count) return { number, count: axis.count }
    },
    returnTo,
    // Read from props.entries directly so the viewer sees newly loaded pages
    // even while this kept-alive grid's masonry layout is suspended.
    posts: () => props.entries.map((entry) => {
      const board = entryBoard(entry) ?? props.board ?? ''
      return { post: entry.post, board, key: tileKey(entry), location: { name: 'post', params: { board, id: entry.post.id }, query } }
    }),
    more: () => {
      if (props.complete) return false
      emit('more')
      return true
    },
    hasMore: () => !props.complete,
    scrollTopFor: (key) => {
      const tile = tileByKey.value.get(key)
      if (!tile) return undefined
      const top = gridTop + tile.top
      if (top >= startTop + headerHeight() && top + Math.min(tile.height, 160) <= startTop + window.innerHeight) return startTop
      return Math.max(0, Math.round(top - (window.innerHeight - Math.min(tile.height, window.innerHeight)) / 2))
    }
  }
}

// --- Pages ------------------------------------------------------------------

// a and d jump to the first post of the previous or next page, loading it
// when needed. Grids without pages move a screen at a time.
let pendingPage: { page: number } | undefined
function pageTop(page: number) {
  const tiles = layout.value.tiles.filter((tile) => tile.page === page)
  return tiles.length ? Math.min(...tiles.map((tile) => tile.top)) : undefined
}
function showPage(page: number) {
  const top = pageTop(page)
  const box = grid.value?.getBoundingClientRect()
  if (top === undefined || !box) return false
  window.scrollTo({ top: Math.max(0, box.top + window.scrollY + top - headerHeight() - 12), behavior: 'instant' })
  measure()
  const first = layout.value.tiles.filter((tile) => tile.page === page).reduce<Tile | undefined>((best, tile) => !best || tile.top < best.top || (tile.top === best.top && tile.index < best.index) ? tile : best, undefined)
  if (first) {
    rememberedKey.value = tileKey(first)
    if (focused.value !== undefined) focusTile(first)
  }
  announce(`Page ${page}`)
  return true
}
function stepPage(direction: 1 | -1) {
  const box = grid.value?.getBoundingClientRect()
  if (!box || !layout.value.tiles.length) return
  if (!props.paged) {
    window.scrollBy({ top: direction * (window.innerHeight - headerHeight() - 60), behavior: 'instant' })
    return
  }
  const line = Math.max(0, -box.top + headerHeight() + 16)
  const current = readingTileAt(line)?.page ?? layout.value.tiles[0].page
  const pages = [...new Set(layout.value.tiles.map((tile) => tile.page))].sort((a, b) => a - b)
  if (direction > 0) {
    const next = pages.find((page) => page > current)
    if (next !== undefined) showPage(next)
    else if (!props.complete) {
      pendingPage = { page: current + 1 }
      announce(`Loading page ${current + 1}…`)
      emit('more')
    } else announce('This is the last page')
    return
  }
  const start = pageTop(current)
  if (start !== undefined && start < line - 24) {
    showPage(current)
    return
  }
  const previous = [...pages].reverse().find((page) => page < current)
  if (previous !== undefined) showPage(previous)
  else if (!atStart.value) {
    pendingPage = { page: current - 1 }
    announce(`Loading page ${current - 1}…`)
    emit('earlier')
  } else {
    window.scrollTo({ top: 0, behavior: 'instant' })
    announce('This is the first page')
  }
}
watch(layout, async () => {
  if (!pendingPage || pageTop(pendingPage.page) === undefined) return
  const { page } = pendingPage
  pendingPage = undefined
  // After the grid keeps its anchor for posts arriving above.
  await nextTick()
  setTimeout(() => { if (enabled) showPage(page) }, 16)
}, { flush: 'post' })

// --- Shortcuts --------------------------------------------------------------

function focusedTile() {
  const active = document.activeElement
  if (!(active instanceof HTMLElement) || !grid.value?.contains(active)) return undefined
  const index = Number(active.dataset.tile)
  return Number.isInteger(index) ? layout.value.tiles[index] : undefined
}

// The pointer and the keyboard each point at a tile. The favorite keys take
// the one that moved last: the tile under the pointer once the mouse moves,
// the focused one once the keyboard moves focus again.
let pointerAt = -1
let keyboardAt = 0
function pointerMoved(event: PointerEvent) {
  if (event.pointerType !== 'touch') pointerAt = performance.now()
}
function keyboardFocused(event: FocusEvent) {
  if ((event.currentTarget as HTMLElement).matches(':focus-visible')) keyboardAt = performance.now()
}

function hoveredTile() {
  if (!hoverable.matches) return undefined
  const link = grid.value?.querySelector<HTMLElement>('[data-tile]:hover')
  const index = Number(link?.dataset.tile)
  return link && Number.isInteger(index) ? layout.value.tiles[index] : undefined
}

function shortcutTile() {
  const focusedOne = focusedTile()
  const hovered = hoveredTile()
  return hovered && (!focusedOne || pointerAt > keyboardAt) ? hovered : focusedOne
}

// A favorite changed by key plays over its tile (favoriteBurst.vue).
let burstId = 0
const bursts = ref(new Map<string, { id: number; wanted: boolean }>())

async function favoriteFocused(wanted: boolean) {
  const tile = shortcutTile()
  if (!tile) return false
  if (!auth.user) {
    announce('Sign in to favorite posts.')
    return
  }
  const board = entryBoard(tile) ?? props.board ?? ''
  try {
    if (isFavorite(board, tile.post.id) === wanted) return announce(wanted ? 'Already a favorite' : 'Not a favorite')
    bursts.value.set(tileKey(tile), { id: ++burstId, wanted })
    // Through the outbox, as on the post page, so this device's copy knows at once.
    await enqueueFavorite(board, tile.post.id, wanted, syncsFavorites(board), postTags(board, tile.post))
    announce(`${wanted ? 'Favorited' : 'Unfavorited'} post #${tile.post.id}`)
  } catch (reason) {
    announce(reason instanceof Error ? reason.message : 'Could not update the favorite.')
  }
}

function changeColumns(step: number) {
  const { min, max } = columnRangeNow.value
  const next = Math.max(min, Math.min(Math.min(max, Math.max(min, props.entries.length)), columnCount.value + step))
  if (next === columnCount.value) return
  setColumns(next)
  announce(`${next} per row`)
}

const sought = ref<string>()
let clearSought: ReturnType<typeof setTimeout>
onUnmounted(() => clearTimeout(clearSought))

function revealPost(board: string, id: number, position?: Pick<GalleryPosition, 'offset' | 'within'>, smooth = false) {
  const tile = layout.value.tiles.find(t => t.post.id === id && (entryBoard(t) ?? props.board ?? '') === board)
  if (!tile || !enabled || !grid.value?.isConnected) return false
  const offset = position ? anchorOffset(position, tile.height, headerHeight(), window.innerHeight) : headerHeight()
  clearTimeout(clearSought)
  rememberedKey.value = sought.value = tileKey(tile)
  clearSought = setTimeout(() => { sought.value = undefined }, 1300)
  window.scrollBy({ top: grid.value.getBoundingClientRect().top + tile.top - offset, behavior: smooth && !reduceMotion() ? 'smooth' : 'instant' })
  measure()
  return true
}

defineExpose({
  revealPost,
  openById(event: MouseEvent, id: number) {
    if (!width.value) measure()
    const tile = layout.value.tiles.find(item => item.post.id === id)
    if (!tile) return false
    void openPost(event, tile, true)
    return true
  },
  openFirst(event: MouseEvent) {
    const first = layout.value.tiles[0]
    if (first) void openPost(event, first)
  },
  /** Focuses a post by its place in the entries, as after Load more. */
  focusIndex(index: number) {
    const tile = layout.value.tiles[index]
    if (tile) focusTile(tile)
  }
})

function enterGrid() {
  const index = roving.value
  const tile = index === undefined ? undefined : layout.value.tiles[index]
  if (tile) focusTile(tile)
}

useShortcuts({
  'grid-enter': { run: enterGrid, when: () => enabled && nothingFocused() },
  'grid-previous': () => stepPage(-1),
  'grid-next': () => stepPage(1),
  'grid-more-columns': () => changeColumns(1),
  'grid-fewer-columns': () => changeColumns(-1),
  'grid-favorite': { run: () => favoriteFocused(true), when: () => Boolean(shortcutTile()) },
  'grid-unfavorite': { run: () => favoriteFocused(false), when: () => Boolean(shortcutTile()) }
}, { when: () => enabled })

// A search sent with ctrl/⌘+Enter lands on its first result.
// A grid on its way out (its search just replaced) leaves the request to the
// one that follows; a new grid places its tiles a frame or two after its
// layout, so the first tile is awaited for up to about a second.
function focusFirstResult(frames = 60) {
  const first = layout.value.tiles[0]
  if (!focusResults.value || !first || !enabled) return
  if (grid.value?.querySelector(`[data-tile="${first.index}"]`)) {
    focusResults.value = false
    focusTile(first)
  } else if (frames > 0) {
    requestAnimationFrame(() => focusFirstResult(frames - 1))
  }
}
watch([focusResults, () => layout.value.tiles.length], ([wanted, count]) => {
  if (wanted && count) void nextTick(() => focusFirstResult())
}, { immediate: true })

// --- Details card -------------------------------------------------------------

// A post's details open beside it when the pointer rests on it or the
// keyboard focuses it; see modules/postPeek.ts for the timing.
const peek = usePostPeek()
const failedPictures = shallowReactive(new WeakSet<Tile['post']>())
function pictureAvailable(tile: Tile, available: boolean) {
  if (!slots.markers) return
  if (available) failedPictures.delete(tile.post)
  else failedPictures.add(tile.post)
}
const hoveredPost = ref<number>()
const highlightedPost = ref<number>()
function highlightPost(index?: number) {
  highlightedPost.value = index
  if (index === undefined) return
  const el = grid.value?.querySelector<HTMLElement>(`[data-tile="${index}"]`)
  if (el) {
    activeLiftEl = el
    applyTileLiftShift(el, grid.value)
  }
}
const hoverable = window.matchMedia('(hover: hover)')
function peekTarget(element: HTMLElement, tile: Tile, source: PeekTarget['source']) {
  // The card names the board only where it differs from the grid's own.
  const board = entryBoard(tile)
  const boardKey = board ?? props.board ?? ''
  return { key: tileKey(tile), post: tile.post, boardKey, board: board !== props.board ? board : undefined, element, source }
}
function pointerPeek(event: PointerEvent, tile: Tile) {
  if (event.pointerType === 'touch' || !hoverable.matches || zoom.value || glide.value) return
  const el = event.currentTarget as HTMLElement
  activeLiftEl = el
  applyTileLiftShift(el, grid.value)
  if (slots.markers) hoveredPost.value = tile.index
  peek.want(peekTarget(el, tile, 'pointer'))
}
function focusPeek(event: FocusEvent, tile: Tile) {
  // Only keyboard focus: a click focuses the tile too, on its way to the post.
  const el = event.currentTarget as HTMLElement
  if (!el.matches(':focus-visible')) return
  activeLiftEl = el
  applyTileLiftShift(el, grid.value)
  peek.want(peekTarget(el, tile, 'focus'))
}
// Resizing the grid moves every tile out from under its card.
watch(() => Boolean(zoom.value || glide.value), (busy) => { if (busy) peek.dismiss() })

// In preview mode a long press opens the card and optionally reveals
// a blurred thumbnail while the finger stays. Sliding the finger moves both to the tile under it, and the page
// holds still. Lifting it opens nothing. The system's link preview, text
// selection and drag of the tile are off (see the style), so the press is
// the grid's own. A finger that moves before the hold is a scroll.
// With motion on hold, the held tile also plays its GIF or video, in either mode.
const holdSlop = 10
const pressed = ref<string>()
let hold: { x: number; y: number; timer: number } | undefined
let holding = false
const marginHold = ref<{ x: number; y: number }>()
let heldMode: 'margin' | 'preview' | 'context menu' | 'motion' | undefined
let swallowClicksUntil = 0

function tileFrom(element: Element | null | undefined) {
  const link = element?.closest<HTMLElement>('[data-tile]')
  if (!link || !grid.value?.contains(link)) return
  const index = Number(link.dataset.tile)
  const tile = tiles.value.find((entry) => entry.index === index)
  return tile && { tile, link }
}

function pressTile(found: { tile: Tile; link: HTMLElement }) {
  const key = tileKey(found.tile)
  if (pressed.value === key) return
  pressed.value = key
  peek.show(peekTarget(found.link, found.tile, 'touch'))
}

function cancelHold() {
  if (hold) clearTimeout(hold.timer)
  hold = undefined
}

function startHold(event: TouchEvent) {
  cancelHold()
  if (holding) return endHold()
  if (event.touches.length !== 1 || zoom.value || glide.value) return
  const found = tileFrom(event.target as Element)
  if (!found) return
  const { clientX: x, clientY: y } = event.touches[0]
  // Let a short tap through to the tile. Only a completed edge hold
  // belongs to the margin, and it shares pinch/scroll cancellation.
  const margin = props.marginBookmarks && slots.markers && screenWidth.value <= 1024 && x < 44
  if (!margin && controls.value.hold === 'system menu') return
  hold = {
    x, y,
    timer: window.setTimeout(() => {
      hold = undefined
      holding = true
      if (margin) {
        heldMode = 'margin'
        marginHold.value = { x, y }
      } else if (controls.value.hold === 'preview') {
        heldMode = 'preview'
        pressTile(found)
        navigator.vibrate?.(8)
      } else if (controls.value.hold === 'context menu') {
        heldMode = 'context menu'
        navigator.vibrate?.(8)
        peek.openMenu(peekTarget(found.link, found.tile, 'touch'), { x, y, touch: true })
      } else if (preferences.value.motionOnRest) {
        heldMode = 'motion'
        pressed.value = tileKey(found.tile)
      }
    }, margin || controls.value.hold === 'preview' || controls.value.hold === 'context menu' ? holdDelay.value : 420)
  }
}

function moveHold(event: TouchEvent) {
  const finger = event.touches[0]
  if (!finger) return
  if (hold && (event.touches.length > 1 || Math.hypot(finger.clientX - hold.x, finger.clientY - hold.y) > holdSlop)) cancelHold()
  if (!holding) return
  if (heldMode === 'context menu' || heldMode === 'margin') return
  if (event.touches.length > 1) return endHold()
  if (event.cancelable) event.preventDefault()
  const found = tileFrom(document.elementFromPoint(finger.clientX, finger.clientY))
  if (found && controls.value.hold === 'preview') pressTile(found)
  else if (found && preferences.value.motionOnRest) pressed.value = tileKey(found.tile)
}

function endHold() {
  cancelHold()
  if (!holding) return
  const mode = heldMode
  holding = false
  heldMode = undefined
  pressed.value = undefined
  if (mode !== 'context menu') peek.dismiss()
  // The lifted finger may still send a click to the tile under it.
  swallowClicksUntil = performance.now() + 600
}

function guardClick(event: MouseEvent) {
  if (performance.now() > swallowClicksUntil) return
  event.preventDefault()
  event.stopPropagation()
}
// Android opens a link menu on a long press, and touch browsers may lift the
// link for drag and drop; the hold takes their place. Desktop right-click opens
// the post context menu unless Shift is held for the browser's own menu.
function guardHold(event: Event) {
  if (hold || holding) event.preventDefault()
}
function openTileMenu(event: MouseEvent) {
  if (hold || holding) {
    event.preventDefault()
    return
  }
  if (event.shiftKey || props.selecting) return
  const found = tileFrom(event.target as Element)
  if (!found) return
  event.preventDefault()
  peek.openMenu(peekTarget(found.link, found.tile, 'pointer'), { x: event.clientX, y: event.clientY })
}
onUnmounted(cancelHold)

// Read after the tile's name: rating, size, and the first artist and character tags.
function describe(tile: Tile) {
  const { post } = tile
  const people = [...(post.tags.artist ?? []).slice(0, 1), ...(post.tags.character ?? []).slice(0, 2)].map((tag) => tag.replaceAll('_', ' '))
  return [post.rating && `${post.rating} rating`, post.dimensions.width && `${post.dimensions.width} × ${post.dimensions.height}`, ...people].filter(Boolean).join(', ')
}
</script>

<template>
  <div
    ref="grid"
    class="post-masonry"
    :class="{ 'edge-to-edge': edgeToEdge, 'is-live': zoom || glide, 'own-hold': controls.hold !== 'system menu' }"
    role="list"
    :aria-label="label ?? 'Posts'"
    :style="{
      height: Math.max(layout.height, held) + 'px',
      '--origin': layout.origin + 'px',
      '--tile-lift-amount': lift
    }"
    @touchstart.passive="startPinch"
    @touchmove="movePinch"
    @touchend.passive="endPinch"
    @touchcancel.passive="endPinch"
    @click.capture="guardClick"
    @contextmenu="openTileMenu"
    @dragstart="guardHold"
    @focusout="focused = undefined"
    @pointermove.passive="pointerMoved"
  >
    <div
      v-for="tile in tiles"
      :key="tileKey(tile)"
      class="tile-item"
      :class="{ 'is-lifted': liftedKey === tileKey(tile) }"
      role="listitem"
      :aria-posinset="tile.index + 1"
      :aria-setsize="complete ? layout.tiles.length : -1"
    >
      <Post
        :data="tile.post"
        :inert="selecting"
        :crop="square"
        :to="postLocation(tile)"
        :fidelity="Fidelity.Sample"
        :style="position(tile)"
        :data-tile="tile.index"
        :tabindex="tile.index === roving ? 0 : -1"
        :aria-describedby="`${uid}-${tile.index}`"
        :data-page="tile.page"
        :navigate="(event: MouseEvent) => openPost(event, tile)"
        :censor="{ ratings: shownBlurredRatings }"
        :revealed="controls.reveal && controls.hold === 'preview' && pressed === tileKey(tile)"
        :held="pressed === tileKey(tile)"
        :favorite="route.name !== 'favorites' && Boolean(isFavorite(entryBoard(tile) ?? props.board ?? '', tile.post.id))"
        :match="props.matchFor?.(tile.post)"
        class="post-tile"
        :class="{ 'is-sought': sought === tileKey(tile), 'from-margin': highlightedPost === tile.index, 'is-arriving': glide && !glide.from.has(tileKey(tile)), 'is-handing-over': handsOver(tile) }"
        @focus="focused = tile.index; keyboardFocused($event); focusPeek($event, tile)"
        @blur="peek.release(tileKey(tile), 'focus')"
        @picture-available="pictureAvailable(tile, $event)"
        @pointerenter="pointerPeek($event, tile)"
        @pointerleave="hoveredPost = undefined; peek.release(tileKey(tile), 'pointer')"
        @keydown="moveFocus($event, tile)"
      />
      <span :id="`${uid}-${tile.index}`" class="visually-hidden">{{ describe(tile) }}</span>
      <div
        v-if="bursts.has(tileKey(tile))"
        class="tile-overlay tile-burst"
        :style="{ ...box(tile), '--tile-lift-origin': position(tile)['--tile-lift-origin'] }"
      >
        <FavoriteBurst
          :key="bursts.get(tileKey(tile))!.id"
          :wanted="bursts.get(tileKey(tile))!.wanted"
          @done="bursts.delete(tileKey(tile))"
        />
      </div>
      <div v-if="$slots.overlay" class="tile-overlay" :style="box(tile)">
        <slot name="overlay" :entry="tile" />
      </div>
    </div>
    <slot v-if="$slots.markers" name="markers" :failed-pictures="failedPictures" :hovered-post="hoveredPost" :highlight-post="highlightPost" :reveal-post="revealPost" :margin-hold="marginHold" :all="layout.tiles" :screen="tiles"
      :height="layout.height" :viewport="viewport" :header="headerHeight()" :moving="Boolean(zoom || glide)" />
    <PostPeek
      :target="peek.target.value"
      :remove-from-album="peek.target.value?.menu && removeFromAlbum?.(peek.target.value.key)"
      @dismiss="peek.dismiss()"
      @favorite="({ key, wanted }) => bursts.set(key, { id: ++burstId, wanted })"
    />
  </div>
</template>

<style scoped>
.tile-item {
  display: contents;
}

.post-masonry:not(.edge-to-edge) {
  --tile-radius: var(--radius-s);
  --tile-frame: inset 0 0 0 1px hsl(0deg 0% 100% / 9%);
  --tile-lift: -4px;
  --tile-lift-scale: 1.75;
  --tile-lift-shadow: hsl(226deg 40% 3% / 85%);
}

.post-masonry {
  position: relative;
  /* A lifted tile rises above its neighbours but never above popouts */
  isolation: isolate;
  overflow-anchor: none;
  touch-action: pan-y;
}

/* A long press belongs to the grid (see the script): no link preview, no
   selection, and on touch screens no dragging the tile away. */
.post-masonry.own-hold > .tile-item > :deep(.post-tile) {
  -webkit-touch-callout: none;
  -webkit-user-select: none;
  user-select: none;
}
@media (any-pointer: coarse) {
  .post-masonry.own-hold > .tile-item > :deep(.post-tile) { -webkit-user-drag: none; }
}

.post-masonry > .tile-item > :deep(.post-tile) {
  position: absolute;
  inset: var(--origin, 0px) auto auto 0;
  z-index: 0;
  border-radius: var(--tile-radius, 0);
  transform: translate(var(--tile-x), var(--tile-y));
  /* Hold z-index above resting tiles while the lifted frame glides back,
     dropping immediately below any newly hovered tile (z-index: 20). */
  transition:
    transform var(--dur-glide) var(--ease-out-soft),
    width var(--dur-glide) var(--ease-out-soft),
    height var(--dur-glide) var(--ease-out-soft),
    z-index var(--tile-lift-dur, var(--dur-glide)) steps(20, start);
}

/* Tiles with gaps lift toward the viewer under the pointer: a rise, a scale
   over their neighbours and a shadow, each at its full value (--tile-lift,
   --tile-lift-scale, --tile-lift-shadow, set where the grid has gaps; the
   edge-to-edge mobile gallery leaves them unset) times --tile-lift-amount,
   which the script derives from how small the tiles are. Only the tile's
   picture frame moves; the link keeps its box for the pointer. */
/* A tile focused from the keyboard lifts the same way. */
.post-masonry > .tile-item > :deep(.post-tile:focus-visible) {
  z-index: 20;
  transition:
    transform var(--dur-glide) var(--ease-out-soft),
    width var(--dur-glide) var(--ease-out-soft),
    height var(--dur-glide) var(--ease-out-soft),
    z-index 0s;
  --tile-shift-x: var(--tile-lift-x, 0px);
  --tile-shift-y: var(--tile-lift-y, calc(var(--tile-lift, 0px) * var(--tile-lift-amount, 0)));
  --tile-scale: calc(1 + (var(--tile-lift-scale, 1) - 1) * var(--tile-lift-amount, 0));
}
@media (hover: hover) {
  .post-masonry > .tile-item > :deep(.post-tile:is(:hover, .from-margin)) {
    z-index: 20;
    transition:
      transform var(--dur-glide) var(--ease-out-soft),
      width var(--dur-glide) var(--ease-out-soft),
      height var(--dur-glide) var(--ease-out-soft),
      z-index 0s;
    --tile-shift-x: var(--tile-lift-x, 0px);
    --tile-shift-y: var(--tile-lift-y, calc(var(--tile-lift, 0px) * var(--tile-lift-amount, 0)));
    --tile-scale: calc(1 + (var(--tile-lift-scale, 1) - 1) * var(--tile-lift-amount, 0));
    --tile-shadow: 0 calc(1.4rem * var(--tile-lift-shadow-amount, var(--tile-lift-amount, 0))) calc(2.2rem * var(--tile-lift-shadow-amount, var(--tile-lift-amount, 0)))
      calc(-1rem * var(--tile-lift-shadow-amount, var(--tile-lift-amount, 0))) var(--tile-lift-shadow, #0000);
  }
}

.post-masonry > .tile-item > :deep(.post-tile.is-sought) {
  outline: 2px solid hsl(var(--primary-light));
  outline-offset: -2px;
}

.post-masonry.is-live {
  overflow: clip;
}

.post-masonry.is-live > .tile-item.is-lifted > :deep(.post-tile) {
  z-index: 25;
  --tile-rise: 0px;
  --tile-scale: 1;
  --tile-shadow: 0 0.8rem 1.6rem -0.4rem var(--tile-lift-shadow, hsl(226deg 40% 3% / 65%));
}
.post-masonry.is-live > .tile-item.is-lifted > .tile-overlay { z-index: 26; }

/* The tile handing over to the post view keeps its lift but drops the
   shadow, which the snapshot would otherwise carry into the box. */
.post-masonry > .tile-item > :deep(.post-tile.is-handing-over),
.post-masonry > .tile-item > :deep(.post-tile.is-handing-over:hover) {
  --tile-shadow: 0 0 #0000;
}

/* Script positions the link and overlay. Leave the picture frame's own
   hover transition running so the lifted tile eases out of its zoom. */
.post-masonry.is-live > .tile-item > :deep(.post-tile),
.post-masonry.is-live > .tile-item:not(.is-lifted) > :deep(.post-tile .post-frame),
.post-masonry.is-live > .tile-item > .tile-overlay {
  transition: none;
}

.tile-overlay {
  position: absolute;
  inset: var(--origin, 0px) auto auto 0;
  pointer-events: none;
  transition: transform var(--dur-glide) var(--ease-out-soft), width var(--dur-glide) var(--ease-out-soft), height var(--dur-glide) var(--ease-out-soft);
}

/* Tiles that were off screen before a new count fade in at their place. */
.post-masonry > .tile-item > :deep(.post-tile.is-arriving) {
  animation: tile-arrive 280ms var(--ease-out-soft) both;
}

@keyframes tile-arrive {
  from { opacity: 0; }
}

.tile-overlay > :deep(*) {
  pointer-events: auto;
}

/* Above the tile, its lift and its own overlay, and never in the pointer's way.
   It lifts with its tile, as the picture frame does (post.vue). */
.post-masonry > .tile-item > .tile-burst {
  z-index: 30;
}
.post-masonry > .tile-item > :deep(.post-tile:focus-visible) ~ .tile-burst {
  --tile-rise: calc(var(--tile-lift, 0px) * var(--tile-lift-amount, 0));
  --tile-scale: calc(1 + (var(--tile-lift-scale, 1) - 1) * var(--tile-lift-amount, 0));
}
@media (hover: hover) {
  .post-masonry > .tile-item > :deep(.post-tile:hover) ~ .tile-burst {
    --tile-rise: calc(var(--tile-lift, 0px) * var(--tile-lift-amount, 0));
    --tile-scale: calc(1 + (var(--tile-lift-scale, 1) - 1) * var(--tile-lift-amount, 0));
  }
}
.post-masonry.is-live > .tile-item.is-lifted > .tile-burst {
  --tile-rise: 0px;
  --tile-scale: 1;
}
.tile-overlay.tile-burst > :deep(.favorite-burst) {
  transform: translateY(var(--tile-rise, 0px)) scale(var(--tile-scale, 1));
  transform-origin: var(--tile-lift-origin, 50%) 50%;
  transition: transform var(--dur-glide) var(--ease-out-soft);
}
html.reduce-motion .tile-overlay.tile-burst > :deep(.favorite-burst),
html.reduce-motion .tile-overlay.tile-burst :deep(.burst-star) { transition: none; }
.tile-overlay.tile-burst > :deep(*) {
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.post-masonry > .tile-item > :deep(.post-tile:focus-visible) {
  outline-offset: -2px;
}

html.reduce-motion .post-masonry > .tile-item > :deep(.post-tile), html.reduce-motion .tile-overlay { transition: none; }

html.reduce-motion .post-masonry > .tile-item > :deep(.post-tile.is-arriving) { animation: none; }
</style>
