<script setup lang="ts">
import { computed, nextTick, onActivated, onDeactivated, onMounted, onUnmounted, ref, watch } from 'vue'
import { useEventListener, useResizeObserver } from '@vueuse/core'
import { useRoute, useRouter } from 'vue-router'
import { Fidelity } from '@/types/common'
import { columnRange, gridWidth, liveColumns, masonry, sizeForColumns, visibleTiles, type GalleryEntry, type GalleryPosition, type Tile } from '@/modules/galleryLayout'
import { activePostTransition, galleryHandoff, plainClick, transitionPost } from '@/modules/galleryNavigation'
import { postBoard } from '@/modules/boards'
import { blurredRatings } from '@/modules/preferences'

const props = defineProps<{ entries: GalleryEntry[]; gap: number; board?: string; restore?: GalleryPosition; label?: string }>()
defineSlots<{ overlay?: (props: { entry: Tile }) => unknown }>()
const size = defineModel<number>('size', { required: true })
const square = defineModel<boolean>('square', { required: true })
const emit = defineEmits<{ position: [GalleryPosition]; more: []; earlier: []; restored: [] }>()
const route = useRoute()
const router = useRouter()
const grid = ref<HTMLElement>()
const width = ref(0)
const viewport = ref({ top: 0, height: window.innerHeight })
const focused = ref<number>()
const layout = computed(() => masonry(props.entries, width.value, size.value, props.gap, square.value, liveColumns.value))
// While the count moves the tiles follow without easing, and the grid clips
// the outer columns until the settling animation has brought them back in.
const clipped = ref(false)
let unclip = 0
watch(liveColumns, (live) => {
  clearTimeout(unclip)
  if (live !== undefined) clipped.value = true
  else unclip = window.setTimeout(() => { clipped.value = false }, 320)
})
onUnmounted(() => clearTimeout(unclip))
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
const tiles = computed(() => {
  if (!width.value) return []
  const { top, height } = viewport.value
  const screen = visibleTiles(layout.value.columns, top - 480, top + height + 600)
  const anchor = activePostTransition.value === undefined ? undefined : tileByKey.value.get(galleryHandoff.value?.tileKey ?? String(activePostTransition.value))
  const retained = focused.value === undefined ? undefined : layout.value.tiles[focused.value]
  for (const tile of [anchor, retained]) if (tile && !screen.includes(tile)) screen.push(tile)
  return screen.sort((a, b) => a.index - b.index)
})

let frame = 0
let enabled = true
function measure() {
  if (!grid.value || !enabled) return
  const rect = grid.value.getBoundingClientRect()
  const height = window.innerHeight
  const top = -rect.top
  const previousTop = viewport.value.top
  width.value = rect.width
  gridWidth.value = rect.width
  viewport.value = { top, height }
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
onMounted(queueMeasure)
onActivated(() => {
  enabled = true
  queueMeasure()
  const handoff = galleryHandoff.value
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
onDeactivated(() => {
  enabled = false
  focused.value = undefined
  cancelAnimationFrame(frame)
  frame = 0
})
onUnmounted(() => cancelAnimationFrame(frame))

watch([layout, () => props.restore], ([next, restore], [previous]) => {
  const { top } = viewport.value
  if (restore && width.value && grid.value && next.tiles.length) {
    const tile = tileByKey.value.get(String(restore.id))
    if (tile) window.scrollBy(0, grid.value.getBoundingClientRect().top + tile.top - restore.offset)
    viewport.value = { ...viewport.value, top: -grid.value.getBoundingClientRect().top }
    emit('restored')
  } else if (width.value && previous.tiles.length && next.tiles.length) {
    const prepended = tileKey(next.tiles[0]) !== tileKey(previous.tiles[0]) && tileByKey.value.has(tileKey(previous.tiles[0]))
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
async function openPost(event: MouseEvent, tile: Tile) {
  if (!plainClick(event)) return
  event.preventDefault()
  if (event instanceof PointerEvent && event.pointerType === 'touch' && performance.now() < skipTap) return
  galleryHandoff.value = {
    post: tile.post, board: postLocation(tile).params.board, tileKey: tileKey(tile), returnTo: route.fullPath,
    fromKeyboard: event.detail === 0, scrollTop: window.scrollY
  }
  activePostTransition.value = tile.post.id
  await nextTick()
  void transitionPost(() => router.push(postLocation(tile))).catch(() => {})
}

function moveFocus(event: KeyboardEvent, tile: Tile) {
  const axis = {
    ArrowDown: [0, 1], ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowLeft: [-1, 0]
  }[event.key]
  const target = event.key === 'Tab' && !event.altKey && !event.ctrlKey && !event.metaKey
    ? layout.value.tiles[tile.index + (event.shiftKey ? -1 : 1)]
    : axis && nearestTile(tile, axis)
  if (!target) return
  event.preventDefault()
  focused.value = target.index
  const box = grid.value?.getBoundingClientRect()
  if (box && (box.top + target.top < 70 || box.top + target.top + Math.min(target.height, 120) > window.innerHeight - 80)) {
    window.scrollBy(0, box.top + target.top - 80)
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

function box(tile: Tile) {
  return {
    width: tile.width + 'px',
    height: tile.height + 'px',
    transform: `translate(${tile.left}px, ${tile.top}px)`
  }
}

// Tiles take their place through variables so CSS can compose the hover
// lift into the same transform: translate first, then scale in the tile's own
// space, around its own centre.
function position(tile: Tile) {
  return {
    width: tile.width + 'px',
    height: tile.height + 'px',
    '--tile-x': tile.left + 'px',
    '--tile-y': tile.top + 'px',
    viewTransitionName: activePostTransition.value === tile.post.id &&
      (!entryBoard(tile) || galleryHandoff.value?.tileKey === tileKey(tile)) ? 'tanaka-post-image' : undefined
  }
}

function fingerDistance(touches: TouchList) {
  const x = touches[0].clientX - touches[1].clientX
  const y = touches[0].clientY - touches[1].clientY
  return { distance: Math.hypot(x, y), vertical: Math.abs(x) <= Math.abs(y) * 0.4 }
}

let pinch: { distance: number; vertical: boolean; columns: number } | undefined
function startPinch(event: TouchEvent) {
  if (event.touches.length === 1 && !pinch) skipTap = 0
  if (event.touches.length !== 2) return
  const start = fingerDistance(event.touches)
  if (start.distance < 12) return
  pinch = { ...start, columns: layout.value.columns.length }
  skipTap = Infinity
}

function movePinch(event: TouchEvent) {
  if (event.touches.length !== 2 || !pinch) return
  if (event.cancelable) event.preventDefault()
  const { distance } = fingerDistance(event.touches)
  const scale = distance / pinch.distance
  if (pinch.vertical) reshape(scale)
  else follow(pinch.columns / scale)
}

function endPinch() {
  if (!pinch) return
  if (!pinch.vertical) settle(pinch.columns)
  pinch = undefined
  skipTap = performance.now() + 350
}

// Spreading the fingers widens the tiles continuously: the grid shows a
// fractional column count until the fingers lift, then settles on a whole
// one. A third of a column toward the next count is enough to reach it.
function columnLimits() {
  const range = columnRange(width.value, props.gap)
  return { min: range.min, max: Math.max(range.min, Math.min(range.max, props.entries.length)) }
}
function follow(columns: number) {
  const { min, max } = columnLimits()
  // Past the ends the grid gives a little and springs back.
  const soft = columns < min ? min - (min - columns) * 0.25 : columns > max ? max + (columns - max) * 0.25 : columns
  liveColumns.value = Math.max(min - 0.3, Math.min(max + 0.3, soft))
}
function settle(from: number) {
  const live = liveColumns.value
  if (live === undefined) return
  const { min, max } = columnLimits()
  const target = live < from ? Math.floor(live + 0.3) : live > from ? Math.ceil(live - 0.3) : from
  size.value = sizeForColumns(width.value, props.gap, Math.max(min, Math.min(max, target)))
  liveColumns.value = undefined
}

// Trackpad pinches resize thumbnails too: ctrl+wheel in Chrome and Firefox,
// gesture events in Safari. A trackpad reports no pinch direction, so Shift
// stands in for the vertical touch pinch: pinching in squares the tiles and
// pinching out restores their shape.
function reshape(scale: number) {
  if (scale > 1.18) square.value = false
  if (scale < 0.85) square.value = true
}
let trackpadFrom: number | undefined
let trackpadTimer = 0
let trackpadShape = 1
useEventListener(grid, 'wheel', (event: WheelEvent) => {
  if (!event.ctrlKey) return
  event.preventDefault()
  // Some browsers move the delta to the x axis while Shift is held.
  const delta = event.deltaY || event.deltaX
  if (event.shiftKey) {
    trackpadShape *= Math.exp(-delta / 100)
    reshape(trackpadShape)
    if (trackpadShape > 1.18 || trackpadShape < 0.85) trackpadShape = 1
    return
  }
  const from = trackpadFrom ??= layout.value.columns.length
  follow((liveColumns.value ?? from) * Math.exp(delta / 200))
  // Wheel events have no end, so a short pause stands for lifting the fingers.
  clearTimeout(trackpadTimer)
  trackpadTimer = window.setTimeout(() => {
    settle(from)
    trackpadFrom = undefined
  }, 160)
}, { passive: false })
useEventListener(grid, 'mousemove', () => { trackpadShape = 1 }, { passive: true })
let gestureFrom = 0
useEventListener(grid, 'gesturestart', (event: Event) => {
  event.preventDefault()
  gestureFrom = layout.value.columns.length
})
useEventListener(grid, 'gesturechange', (event: Event) => {
  event.preventDefault()
  const gesture = event as Event & { scale: number; shiftKey?: boolean }
  if (gesture.shiftKey) reshape(gesture.scale)
  else follow(gestureFrom / gesture.scale)
})
useEventListener(grid, 'gestureend', (event: Event) => {
  event.preventDefault()
  settle(gestureFrom)
})
onUnmounted(() => clearTimeout(trackpadTimer))
</script>

<template>
  <div
    ref="grid"
    class="post-masonry"
    :class="{ 'is-live': liveColumns !== undefined, 'is-clipped': clipped }"
    :aria-label="label ?? 'Posts'"
    :style="{ height: layout.height + 'px' }"
    @touchstart.passive="startPinch"
    @touchmove="movePinch"
    @touchend.passive="endPinch"
    @touchcancel.passive="endPinch"
    @focusout="focused = undefined"
  >
    <template v-for="tile in tiles" :key="tileKey(tile)">
      <Post
        :data="tile.post"
        :crop="square"
        :to="postLocation(tile)"
        :fidelity="Fidelity.Sample"
        :style="position(tile)"
        :data-tile="tile.index"
        :data-page="tile.page"
        :navigate="(event: MouseEvent) => openPost(event, tile)"
        :censor="{ ratings: blurredRatings }"
        class="post-tile"
        @focus="focused = tile.index"
        @keydown="moveFocus($event, tile)"
      />
      <div v-if="$slots.overlay" class="tile-overlay" :style="box(tile)">
        <slot name="overlay" :entry="tile" />
      </div>
    </template>
  </div>
</template>

<style scoped>
.post-masonry {
  position: relative;
  /* A lifted tile rises above its neighbours but never above popouts */
  isolation: isolate;
  overflow-anchor: none;
  touch-action: pan-y;
}

.post-masonry > :deep(.post-tile) {
  position: absolute;
  inset: 0 auto auto 0;
  border-radius: var(--tile-radius, 0);
  transform: translate(var(--tile-x), calc(var(--tile-y) + var(--tile-rise, 0px))) scale(var(--tile-scale, 1));
  transition:
    transform 280ms var(--gallery-ease), width 280ms var(--gallery-ease), height 280ms var(--gallery-ease),
    box-shadow 220ms var(--ease-out-soft);
}

/* Tiles with gaps lift toward the viewer under the pointer: a small rise
   and scale over their neighbours (--tile-lift is set where the grid has
   gaps; the edge-to-edge mobile gallery keeps it at zero). */
@media (hover: hover) {
  .post-masonry > :deep(.post-tile:hover) {
    z-index: 1;
    --tile-rise: var(--tile-lift, 0px);
    --tile-scale: var(--tile-lift-scale, 1);
    box-shadow: var(--tile-lift-shadow, none);
  }
}

.post-masonry.is-clipped {
  overflow-x: clip;
}

.post-masonry.is-live > :deep(.post-tile), .post-masonry.is-live > .tile-overlay {
  transition: none;
}

.tile-overlay {
  position: absolute;
  inset: 0 auto auto 0;
  pointer-events: none;
  transition: transform 280ms var(--gallery-ease), width 280ms var(--gallery-ease), height 280ms var(--gallery-ease);
}

.tile-overlay > :deep(*) {
  pointer-events: auto;
}

.post-masonry > :deep(.post-tile:focus-visible) {
  z-index: 1;
  outline: 3px solid hsl(var(--accent));
  outline-offset: -3px;
}

@media (prefers-reduced-motion: reduce) {
  .post-masonry > :deep(.post-tile), .tile-overlay { transition: none; }
}
</style>
