<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useEventListener } from '@vueuse/core'
import { isFavorite } from '@/modules/accountMirror'
import { blurred } from '@/modules/preferences'
import { marginArt, marginStats, seedFor, type Drawing } from './marginSketches'
import { postBoard } from '@/modules/boards'
import { useGalleryBookmarks, type Bookmark } from './galleryBookmarks'
import { anchorOffset } from '@/modules/galleryAnchor'
import { scrollTime } from './scrollTime'
import { holdDelay } from '@/modules/controls'
import type { CollectionAxis } from './collectionAxis'
import type { ArchiveRange } from './archiveRange'
import { reduceMotion } from '@/modules/interfaceSettings'
import ErasingBookmark from './ErasingBookmark.vue'
import SketchStudy from './SketchStudy.vue'
import MarginInk from './MarginInk.vue'
import ArchiveSpine from './ArchiveSpine.vue'
import type { GalleryPosition, Tile } from '@/modules/galleryLayout'
import { scrubber, showBookmarks, showDates, showHighlights, showTagArt } from './galleryAppearance'

const props = defineProps<{
  collection?: CollectionAxis
  query: string
  terms: string[]
  marginHold?: { x: number; y: number }
  failedPictures: WeakSet<Tile['post']>
  hoveredPost?: number
  highlightPost: (index?: number) => void
  revealPost?: (board: string, id: number, position?: Pick<GalleryPosition, 'offset' | 'within'>, smooth?: boolean) => boolean
  board: string
  restoreMark: (position: GalleryPosition & { board: string }) => Promise<string | undefined>
  all: Tile[]
  screen: Tile[]
  height: number
  viewport: { top: number; height: number }
  header: number
  moving: boolean
  hidden: boolean
  order?: string
  bounds?: ArchiveRange
  busy: boolean
  complete: boolean
  seek?: (target: string | GalleryPosition) => Promise<string | undefined>
}>()

const scrolling = ref(true)
const origin = shallowRef<GalleryPosition & { time: number; board: string }>()
const message = ref('')
const { marks: savedMarks, update, scope } = useGalleryBookmarks(props.query, text => message.value = text)
const marks = computed(() => {
  if (!showBookmarks.value) return []
  const axis = props.collection
  if (!axis) return savedMarks.value
  return savedMarks.value.flatMap(mark => {
    const n = axis.number(mark.board, mark.id)
    if (!n && axis.kind === 'favorites') return []
    return [{ ...mark, time: n ? axis.dates?.[n - 1] ?? n : mark.time }]
  })
})
watch(showBookmarks, enabled => {
  if (enabled) return
  cancelPress()
  hoverY.value = undefined
  erasing.value = undefined
  pulse.value = undefined
})
watch(scope, () => {
  origin.value = undefined
  erasing.value = undefined
  message.value = ''
  cancelPress()
})
const source = (tile: Tile) => tile.board ?? postBoard(tile.post) ?? props.board
const line = computed(() => Math.max(0, props.viewport.top + props.header))
const current = computed(() => {
  let anchor: Tile | undefined
  for (const tile of props.screen) {
    if (tile.top <= line.value && (!anchor || tile.top >= anchor.top)) anchor = tile
  }
  return anchor ?? props.screen[0]
})
const available = computed(() => props.viewport.height - props.header)
// Resolve the saved offset only when the layout or origin changes, not on scroll.
const originTop = computed(() => {
  const saved = origin.value
  if (!saved) return
  const tile = props.all.find(t => t.post.id === saved.id && source(t) === saved.board)
  return tile && tile.top - saved.offset
})
const returnTime = computed(() => {
  // A replaced archive window may no longer contain the original post.
  const top = originTop.value
  if (top !== undefined && Math.abs(top - props.viewport.top) <= 2 * available.value) return
  const saved = origin.value
  if (!saved || !props.collection) return saved?.time
  const n = props.collection.number(saved.board, saved.id)
  if (n) return props.collection.dates?.[n - 1] ?? n
  return props.collection.kind === 'favorites' ? undefined : saved.time
})
// A partial window can be short even when the archive spans years.
const scrollRange = computed(() => props.complete ? Math.max(0, props.height - available.value) : Infinity)
const showScrubber = computed(() => scrubber.value && props.seek && available.value > 0 && scrollRange.value >= available.value / 2)
const curveTime = computed(() => showScrubber.value ? scrollTime(props.screen, line.value, props.viewport.height, coordinate) : undefined)
const tileKey = (tile: Tile) => source(tile) + ':' + tile.post.id
const screenKeys = computed(() => new Set(props.screen.map(tileKey)))
const allMarks = computed(() => {
  if (!marks.value.length) return []
  const tiles = new Map(props.all.map(tile => [tileKey(tile), tile]))
  return marks.value.flatMap(mark => {
    const tile = tiles.get(mark.board + ':' + mark.id)
    return tile ? [{ mark, top: tile.top + tile.height * mark.within }] : []
  })
})
const visibleMarks = computed(() => allMarks.value.filter(({ mark }) => screenKeys.value.has(mark.board + ':' + mark.id)))
const hoverY = ref<number>()
function nearbyMark(y: number) {
  return visibleMarks.value.filter(item => y >= item.top - 14 && y <= item.top + 22)
    .sort((a, b) => Math.abs(y - a.top) - Math.abs(y - b.top))[0]
}
const removing = computed(() => hoverY.value === undefined ? undefined : nearbyMark(props.viewport.top + hoverY.value))
let press: { x: number; y: number; timer: number } | undefined
function cancelPress() {
  clearTimeout(press?.timer)
  press = undefined
}
const pulse = shallowRef<{ id: number; x: number; y: number; removed: boolean }>()
const drawingKey = ref<string>()
const erasing = shallowRef<{ mark: Bookmark; top: number }>()
const hideCursor = ref(false)
let eraseTimer: ReturnType<typeof setTimeout>
function rubOut(item: { mark: Bookmark; top: number }) {
  if (reduceMotion()) return
  erasing.value = item
  hideCursor.value = hoverY.value !== undefined && Math.abs(props.viewport.top + hoverY.value - item.top) < 23
  clearTimeout(eraseTimer)
  eraseTimer = setTimeout(() => erasing.value = undefined, 680)
}
onUnmounted(() => clearTimeout(eraseTimer))
let sequence = 0
let pulseTimer: ReturnType<typeof setTimeout>
function confirmMark(x: number, y: number, removed: boolean, touch: boolean, key?: string) {
  if (!touch) {
    drawingKey.value = key
    clearTimeout(pulseTimer)
    pulse.value = undefined
    pulseTimer = setTimeout(() => drawingKey.value = undefined, 800)
    return
  }
  drawingKey.value = undefined
  reveal()
  pulse.value = { id: ++sequence, x, y, removed }
  clearTimeout(pulseTimer)
  pulseTimer = setTimeout(() => pulse.value = undefined, 800)
}
onUnmounted(() => clearTimeout(pulseTimer))
function removeMark(mark: Bookmark, event: MouseEvent) {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const x = event.clientX || box.left + box.width / 2
  const y = event.clientY || box.top + box.height / 2
  const touch = 'pointerType' in event ? event.pointerType === 'touch' : matchMedia('(hover: none)').matches
  update('DELETE', mark, () => confirmMark(x, y, true, touch))
}
watch(() => props.marginHold, point => {
  if (point && !props.hidden && !props.busy && !props.moving) markAt(point.y, point.x, true)
})
function markAt(clientY: number, clientX?: number, touch = false) {
  if (!showBookmarks.value) return
  const y = props.viewport.top + clientY
  const left = props.screen.filter(tile => tile.left === 0)
  const tile = left.find(t => t.top <= y && y <= t.top + t.height)
    ?? left.find(t => t.top > y) ?? left.at(-1)
  if (!tile) return
  const existing = nearbyMark(y)
  const key = existing ? undefined : crypto.randomUUID()
  const saved = () => {
    confirmMark(clientX ?? 0, clientY, !!existing, touch, key)
    if (!touch && existing && clientX !== undefined) rubOut(existing)
    else erasing.value = undefined
  }
  if (existing) update('DELETE', existing.mark, saved)
  else if (key) update('PUT', {
    key, board: source(tile), time: +date(tile) || null, id: tile.post.id,
    page: tile.page, offset: tile.top - props.viewport.top,
    within: Math.max(0, Math.min(1, (y - tile.top) / tile.height))
  }, saved)
}
function pressMargin(e: PointerEvent) {
  cancelPress()
  if (!e.isPrimary || e.button !== 0 || props.busy) return
  const { clientX: x, clientY: y } = e
  if (e.pointerType === 'mouse') {
    press = { x, y, timer: 0 }
    return
  }
  const timer = window.setTimeout(() => {
    markAt(y, x, true)
    press = undefined
  }, holdDelay.value)
  press = { x, y, timer }
}
function releaseMargin(e: PointerEvent) {
  if (press && e.pointerType === 'mouse' && e.button === 0) markAt(e.clientY, e.clientX)
  cancelPress()
}
function moveMargin(e: PointerEvent) {
  if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancelPress()
  if (e.pointerType !== 'mouse') return
  hideCursor.value = false
  hoverY.value = e.clientY
}
watch([line, () => props.moving, () => props.hidden, () => props.busy], cancelPress)
onUnmounted(cancelPress)
const chronological = computed(() => !props.order || ['id', 'id_asc', 'id_desc'].includes(props.order))
const score = computed(() => ['score', 'score_desc', 'score_asc'].includes(props.order ?? ''))
function coordinate(tile: Tile) {
  const axis = props.collection
  if (!axis) return Date.parse(tile.post.createdAt ?? '')
  const n = axis.number(source(tile), tile.post.id) ?? tile.index + 1
  return axis.dates?.[n - 1] ?? n
}
const date = (tile: Tile) => new Date(coordinate(tile))
const day = new Intl.DateTimeFormat('en', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })
const month = new Intl.DateTimeFormat('en', { timeZone: 'UTC', month: 'short', year: 'numeric' })

// Sample the first batch only. Appending another page shouldn't re-label the grid.
const scale = computed(() => {
  const sample = props.all.slice(0, 24)
  if (sample.length < 2) return 'Day'
  const hours = Math.abs(+date(sample[0]) - +date(sample[sample.length - 1])) / 3600000
  return hours < 1 ? 'Quarter' : hours < 12 ? 'Hour' : hours < 240 ? 'Day' : hours < 24 * 180 ? 'Month' : 'Year'
})
function label(tile: Tile, chapter = false) {
  const axis = props.collection
  if (axis && !axis.dates) {
    const n = coordinate(tile)
    const prefix = axis.kind === 'favorites' ? '#' : 'p. '
    return prefix + n + (chapter ? '' : ' / ' + axis.count)
  }
  const value = tile.post.votes?.score
  if (score.value && Number.isFinite(value)) return chapter ? '★ ' + Math.floor(value / 100) * 100 + '+' : '★ ' + value
  if (!chronological.value) return chapter ? '' : '#' + (tile.index + 1)
  const d = date(tile)
  if (!Number.isFinite(+d)) return ''
  if (!chapter) return axis ? '#' + axis.number(source(tile), tile.post.id) + ' / ' + axis.count : ''
  if (scale.value === 'Year') return String(d.getUTCFullYear())
  if (scale.value === 'Month') return month.format(d)
  if (scale.value === 'Day') return day.format(d)
  const minutes = scale.value === 'Quarter' ? Math.floor(d.getUTCMinutes() / 15) * 15 : 0
  return day.format(d).replace(/,? \d{4}$/, '') + ' · ' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(minutes).padStart(2, '0')
}
const allFlags = computed(() => {
  const result: { top: number; text: string; index: number; seed: number }[] = []
  if (!showDates.value) return result
  let last = -Infinity
  let previous = ''
  for (const tile of props.all) {
    if (props.collection && !props.collection.dates && tile.left !== 0) continue
    const text = label(tile, true)
    const boundary = text && text !== previous
    previous = text
    if (!boundary) continue
    if (tile.top - last < 116 || allMarks.value.some(item => Math.abs(tile.top - item.top) < 116)) continue
    result.push({ top: tile.top, text, index: tile.index, seed: seedFor(source(tile), tile.post.id) })
    last = tile.top
  }
  return result
})
const flagsByIndex = computed(() => new Map(allFlags.value.map(flag => [flag.index, flag])))
const flags = computed(() => props.screen.flatMap(tile => flagsByIndex.value.get(tile.index) ?? []))
const stats = computed(() => marginStats(props.all, props.terms, showTagArt.value, source, props.failedPictures))
// Chapters is keyed by query. Keep only the current loaded window's placements.
const layoutInk = computed<Map<string, Drawing>>(previous => {
  if (!showHighlights.value || props.collection?.kind === 'series') return new Map()
  const occupied = [...allFlags.value, ...allMarks.value].map(item => item.top)
  const placed = marginArt(props.all, stats.value, occupied,
    !props.collection && chronological.value, source, props.collection?.kind === 'favorites' ? () => false : isFavorite,
    blurred, available.value, previous, props.collection)
  return new Map(placed.map(item => [item.key, item]))
})
const drawings = computed(() => props.screen.flatMap(tile => {
  const drawing = layoutInk.value.get(tileKey(tile))
  return drawing ? [{ ...drawing, index: tile.index }] : []
}))
// The gutter stays a single bookmark target. Hit-test the ink without
// intercepting clicks or opening a post preview.
const hoveredSketch = computed(() => {
  if (hoverY.value === undefined || props.hidden || props.moving || !showHighlights.value) return
  const y = props.viewport.top + hoverY.value
  return drawings.value.find(item => Math.abs(item.top - y) <= (item.study?.text ? 44 : 18))?.index
})
watch(hoveredSketch, index => props.highlightPost(index))
onUnmounted(() => props.highlightPost())
let timer: ReturnType<typeof setTimeout>
function reveal() {
  scrolling.value = true
  clearTimeout(timer)
  timer = setTimeout(() => scrolling.value = false, 1100)
}
// Only the right edge needs a tap to reveal its sleeping controls.
const railAwake = ref(false)
let edgeTimer: ReturnType<typeof setTimeout>
useEventListener(window, 'pointerdown', e => {
  if (props.hidden || e.pointerType !== 'touch' || window.innerWidth - e.clientX > 44) return
  railAwake.value = true
  clearTimeout(edgeTimer)
  edgeTimer = setTimeout(() => railAwake.value = false, 1800)
}, { passive: true, capture: true })
onUnmounted(() => clearTimeout(edgeTimer))
watch(line, reveal, { immediate: true })
onUnmounted(() => clearTimeout(timer))
function here() {
  const tile = current.value
  return { board: source(tile), id: tile.post.id, page: tile.page, offset: tile.top - props.viewport.top }
}
async function jump(target: string | (GalleryPosition & { board: string }), returning = false) {
  if (props.busy || !current.value) return
  const owner = scope.value
  const from = { ...here(), time: +date(current.value) }
  message.value = ''
  const tile = typeof target !== 'string' && props.all.find(t => t.post.id === target.id && source(t) === target.board)
  if (tile && typeof target !== 'string') {
    if (!props.revealPost?.(source(tile), tile.post.id, target, true)) {
      window.scrollBy({ top: tile.top - props.viewport.top - anchorOffset(target, tile.height, props.header, props.viewport.height), behavior: reduceMotion() ? 'instant' : 'smooth' })
    }
  } else {
    const error = typeof target === 'string' ? await props.seek?.(target) : await props.restoreMark(target)
    if (scope.value !== owner) return
    if (error) {
      message.value = error
      return
    }
  }
  origin.value = returning ? undefined : origin.value ?? from
}
const ascending = computed(() => props.collection?.ascending ?? (props.order === 'id' || props.order === 'id_asc'))
const axisBounds = computed(() => {
  const axis = props.collection
  if (!axis) return props.bounds
  if (!axis.dates) return { start: 1, end: Math.max(1, axis.count) }
  const first = axis.dates[0], last = axis.dates[axis.count - 1]
  return { start: Math.min(first, last), end: Math.max(first, last) }
})
</script>

<template>
  <div v-if="scrubber || showBookmarks" v-show="!hidden && !moving" class="markers" :class="{ resting: !railAwake && !scrolling && !busy, quiet: !scrolling }" role="presentation">
    <TransitionGroup tag="div" class="sketch-layer" name="ink" appear>
      <component v-for="drawing in drawings" :is="drawing.study ? SketchStudy : MarginInk"
        :key="drawing.key + (drawing.tag ?? drawing.motif)" class="note centered decoration"
        :class="{ linked: drawing.index === hoveredPost || drawing.index === hoveredSketch, tinted: drawing.priority === 0 || drawing.priority === 2 }"
        :style="{ top: drawing.top + 'px' }" :seed="drawing.seed"
        v-bind="drawing.study ? { item: drawing.study } : { motif: drawing.motif }" />
    </TransitionGroup>
    <TransitionGroup name="ink" appear>
      <MarginInk v-for="flag in flags" :key="flag.index" class="note"
        :style="{ top: flag.top + 'px' }" :seed="flag.seed" :label="flag.text" />
      <MarginInk v-for="item in visibleMarks" :key="item.mark.key" class="note ribbon" :draw="drawingKey === item.mark.key"
        :style="{ top: item.top + 'px' }" :seed="seedFor(item.mark.key, item.mark.id)" motif="bookmark" />
    </TransitionGroup>
    <button v-if="showBookmarks" type="button" class="margin" :class="{ removing, rubbing: erasing && hideCursor }" aria-label="Bookmark this position"
      @selectstart.prevent
      @click="!$event.detail && !busy && markAt(header + 1)" @pointerdown="pressMargin" @pointerenter="moveMargin" @pointermove="moveMargin"
      @pointerup="releaseMargin" @pointercancel="cancelPress" @pointerleave="hoverY = undefined; cancelPress()"
      @contextmenu.prevent>
      <Transition name="tip">
        <span v-if="removing" class="remove-tip" aria-hidden="true" :style="{ top: removing.top + 'px' }">Remove bookmark</span>
      </Transition>
    </button>
    <ErasingBookmark v-if="erasing" :key="erasing.mark.key" class="note ribbon"
      :style="{ top: erasing.top + 'px' }" :seed="seedFor(erasing.mark.key, erasing.mark.id)" />
    <span v-if="pulse" :key="pulse.id" class="mark-pulse" aria-hidden="true"
      :style="{ left: pulse.x + 'px', top: pulse.y + 'px', '--rise': Math.min(64, Math.max(0, pulse.y - 24)) + 'px' }">
      <b :class="{ inward: pulse.x > 88 }">{{ pulse.removed ? '−' : '+' }}</b>
    </span>
    <ArchiveSpine v-if="current && (scrubber || marks.length || collection?.resume || returnTime !== undefined)"
      :key="collection?.dates ? 'dated' : 'default'" :bounds="axisBounds" :collection="collection" :readout="label(current)" :scrolling="scrolling"
      :origin="returnTime" :bookmarks="marks" :curve-time="curveTime" :scroll-range="scrollRange"
      @return-to-origin="origin && jump(origin, true)" @go-to-bookmark="jump" @remove-bookmark="removeMark"
      :enabled="scrubber" :current="+date(current)" :chronological="chronological" :ascending="ascending"
      :busy="busy" :jump="seek ? jump : undefined" :interactive="!!showScrubber" />
    <span class="visually-hidden" role="status">{{ busy ? 'Loading archive posts' : '' }}</span>
    <button v-if="message" class="button stamp" @click="message = ''">{{ message }} ×</button>
  </div>
</template>

<style scoped>
.markers {
  --inset: calc((var(--space-5) - var(--margin)) / 2);
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 4;
  font-size: var(--type-meta);
  font-weight: 700;
}
.margin {
  position: absolute;
  inset-block: 0;
  height: 100%;
  right: 100%;
  width: var(--space-5);
  padding: 0;
  border: 0;
  background: transparent;
  cursor: url('./cursor-marker.svg') 3 0, crosshair;
  touch-action: pan-y;
  pointer-events: auto;
  -webkit-touch-callout: none;
  -webkit-user-select: none;
  user-select: none;
}
@media (max-width: 1024px) {
  .markers { --inset: 0px; }
  .margin { width: var(--margin); }
}
@media (max-width: 1024px) and (hover: none) {
  .note {
    transition: opacity var(--dur-glide) var(--ease-out-soft);
  }
  /* Keep the scroll fade independent of individual virtualized SVG nodes. */
  .sketch-layer {
    transition: opacity var(--dur-spring) ease-in-out;
  }
  .quiet .sketch-layer {
    opacity: 0;
    transition-duration: calc(var(--dur-spring) + var(--dur-glide));
  }
  .note.ink-enter-from, .note.ink-leave-to { opacity: 0; }
  @media (prefers-reduced-motion: no-preference) {
    html:not(.reduce-motion) .note {
      transition: opacity var(--dur-glide) var(--ease-out-soft), translate var(--dur-glide) var(--ease-out-soft);
    }
    html:not(.reduce-motion) :is(.note.ink-enter-from, .note.ink-leave-to) {
      translate: -4px var(--alignment, 0%);
    }
  }
  html .note.decoration {
    transition: opacity var(--dur-spring) ease-in-out;
  }
}
.mark-pulse {
  position: fixed;
  pointer-events: none;
  z-index: 5;
  color: hsl(var(--aer));
  animation: confirm-mark 800ms linear both;
}
.mark-pulse::before {
  content: '';
  position: absolute;
  width: 17rem;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  background: radial-gradient(closest-side, hsl(var(--aer) / .95), hsl(var(--aqua) / .55) 50%, transparent);
}
.mark-pulse b {
  position: absolute;
  left: 2.5rem;
  top: calc(-1 * var(--rise));
  translate: 0 -50%;
  display: grid;
  place-items: center;
  width: var(--size-m);
  aspect-ratio: 1;
  border-radius: 50%;
  background: hsl(var(--aer));
  color: hsl(var(--surface-sunken));
  font-size: 1.35rem;
}
.mark-pulse b.inward { left: auto; right: 2.5rem; }
@keyframes confirm-mark {
  0%, 100% { opacity: 0; }
  16%, 42% { opacity: 1; }
}
@media (prefers-reduced-motion: no-preference) {
  html:not(.reduce-motion) .mark-pulse::before { animation: bloom 800ms linear both; }
}
@keyframes bloom { from { scale: .05; } to { scale: 1.4; } }
.margin.rubbing { cursor: none; }
.margin.removing { cursor: url('./cursor-eraser.svg') 8 21, pointer; }
.remove-tip {
  position: absolute;
  left: calc(100% + var(--space-2));
  transform: translateY(-50%);
  pointer-events: none;
  white-space: nowrap;
  font-size: var(--type-meta);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-m);
  color: hsl(var(--surface-sunken));
  background: hsl(var(--aer));
  box-shadow: var(--popout-shadow);
  z-index: 2;
}
.tip-enter-active {
  transition: opacity var(--dur-snap) var(--ease-out-soft), translate var(--dur-spring) var(--ease-spring);
}
.tip-leave-active {
  transition: opacity var(--dur-snap) var(--ease-out-soft), translate var(--dur-snap) var(--ease-out-soft);
}
.tip-enter-from, .tip-leave-to {
  opacity: 0;
  translate: calc(-1 * var(--space-2)) 0;
}
.note {
  position: absolute;
  right: calc(100% + var(--inset));
}
@media (hover: hover) {
  .decoration { transition: opacity var(--dur-snap) var(--ease-out-soft), color var(--dur-snap) var(--ease-out-soft); }
  .decoration.linked { opacity: 1; }
  .decoration.linked:not(.tinted) { color: hsl(var(--neutral-light)); }
}
.centered { --alignment: -50%; translate: 0 var(--alignment); }
/* Keep the arrow at the saved offset, with the ribbon underneath. */
.ribbon { --alignment: -17.14%; translate: 0 var(--alignment); }
.stamp {
  position: fixed;
  top: calc(var(--header-bottom) + var(--space-3));
  right: var(--space-3);
  pointer-events: auto;
  background: hsl(var(--surface-sunken) / 94%);
  color: hsl(var(--neutral-light));
  box-shadow: var(--popout-shadow);
}
</style>
