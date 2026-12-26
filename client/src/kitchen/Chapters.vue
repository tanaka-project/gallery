<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
import { isFavorite } from '@/modules/accountMirror'
import { blurred } from '@/modules/preferences'
import { marginArt, marginStats, seedFor, sketches, strokes } from './marginSketches'
import { postBoard } from '@/modules/boards'
import { useGalleryBookmarks } from './galleryBookmarks'
import { scrollTime } from './scrollTime'
import { holdDelay } from '@/modules/controls'
import type { ArchiveRange } from './archiveRange'
import ArchiveSpine from './ArchiveSpine.vue'
import type { GalleryPosition, Tile } from '@/modules/galleryLayout'
import { chapterColumns } from '@/modules/devMode'

const props = defineProps<{
  query: string
  terms: string[]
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
const { marks, update, scope } = useGalleryBookmarks(props.query, text => message.value = text)
watch(scope, () => {
  origin.value = undefined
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
  return origin.value?.time
})
// A partial window can be short even when the archive spans years.
const scrollRange = computed(() => props.complete ? Math.max(0, props.height - available.value) : Infinity)
const showScrubber = computed(() => props.seek && available.value > 0 && scrollRange.value >= available.value / 2)
const curveTime = computed(() => showScrubber.value ? scrollTime(props.screen, line.value, props.viewport.height) : undefined)
const visibleMarks = computed(() => {
  const tiles = new Map(props.screen.map(tile => [source(tile) + ':' + tile.post.id, tile]))
  return marks.value.flatMap(mark => {
    const tile = tiles.get(mark.board + ':' + mark.id)
    return tile ? [{ mark, top: tile.top + tile.height * mark.within }] : []
  })
})
const hoverY = ref<number>()
const guideScale = ref(1)
const guide = computed(() => hoverY.value === undefined ? undefined : props.viewport.top + hoverY.value)
function nearbyMark(y: number) {
  return visibleMarks.value.filter(item => Math.abs(y - item.top) < 14)
    .sort((a, b) => Math.abs(y - a.top) - Math.abs(y - b.top))[0]
}
const removing = computed(() => guide.value === undefined ? undefined : nearbyMark(guide.value))
let press: { x: number; y: number; timer: number } | undefined
function cancelPress() {
  clearTimeout(press?.timer)
  press = undefined
}
function markAt(clientY: number) {
  const y = props.viewport.top + clientY
  const left = props.screen.filter(tile => tile.left === 0)
  const tile = left.find(t => t.top <= y && y <= t.top + t.height)
    ?? left.find(t => t.top > y) ?? left.at(-1)
  if (!tile) return
  const existing = nearbyMark(y)
  if (existing) update('DELETE', existing.mark)
  else update('PUT', {
    key: crypto.randomUUID(), board: source(tile), time: +date(tile) || null, id: tile.post.id,
    page: tile.page, offset: tile.top - props.viewport.top,
    within: Math.max(0, Math.min(1, (y - tile.top) / tile.height))
  })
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
    markAt(y)
    press = undefined
  }, holdDelay.value)
  press = { x, y, timer }
}
function releaseMargin(e: PointerEvent) {
  if (press && e.pointerType === 'mouse' && e.button === 0) markAt(e.clientY)
  cancelPress()
}
function moveMargin(e: PointerEvent) {
  if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancelPress()
  if (e.pointerType !== 'mouse') return
  hoverY.value = e.clientY
  const margin = e.currentTarget as HTMLElement
  const across = Math.max(0, Math.min(1, e.offsetX / margin.clientWidth))
  guideScale.value = .65 + .5 * across
}
watch([line, () => props.moving, () => props.hidden, () => props.busy], cancelPress)
onUnmounted(cancelPress)
const chronological = computed(() => !props.order || ['id', 'id_asc', 'id_desc'].includes(props.order))
const score = computed(() => ['score', 'score_desc', 'score_asc'].includes(props.order ?? ''))
const date = (tile: Tile) => new Date(String(tile.post.createdAt ?? ''))
const day = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' })
const month = new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric' })
const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })

// Sample the first batch only. Appending another page shouldn't re-label the grid.
const scale = computed(() => {
  const sample = props.all.slice(0, 24)
  if (sample.length < 2) return 'Day'
  const hours = Math.abs(+date(sample[0]) - +date(sample[sample.length - 1])) / 3600000
  return hours < 1 ? 'Quarter' : hours < 12 ? 'Hour' : hours < 240 ? 'Day' : hours < 24 * 180 ? 'Month' : 'Year'
})
function label(tile: Tile, chapter = false) {
  const value = tile.post.votes?.score
  if (score.value && Number.isFinite(value)) return chapter ? '★ ' + Math.floor(value / 100) * 100 + '+' : '★ ' + value
  if (!chronological.value) return chapter ? '' : '#' + (tile.index + 1)
  const d = date(tile)
  if (!Number.isFinite(+d)) return ''
  if (!chapter) return day.format(d) + ' · ' + time.format(d)
  if (scale.value === 'Year') return String(d.getFullYear())
  if (scale.value === 'Month') return month.format(d)
  if (scale.value === 'Day') return day.format(d)
  const minutes = scale.value === 'Quarter' ? Math.floor(d.getMinutes() / 15) * 15 : 0
  return day.format(d).replace(/,? \d{4}$/, '') + ' · ' + String(d.getHours()).padStart(2, '0') + ':' + String(minutes).padStart(2, '0')
}
const flags = computed(() => {
  const result: { top: number; text: string; index: number; seed: number }[] = []
  let last = -Infinity
  for (const tile of props.screen) {
    const previous = props.all[tile.index - 1]
    if (tile.top - last < 116 || visibleMarks.value.some(item => Math.abs(tile.top - item.top) < 116)) continue
    const text = label(tile, true)
    if (!text || (previous && text === label(previous, true))) continue
    result.push({ top: tile.top, text, index: tile.index, seed: seedFor(source(tile), tile.post.id) })
    last = tile.top
  }
  return result
})
const stats = computed(() => marginStats(props.all, props.terms))
const drawings = computed(() => marginArt(props.screen, props.all, stats.value,
  [...flags.value, ...visibleMarks.value].map(item => item.top), chronological.value, source, isFavorite, blurred))
let timer: ReturnType<typeof setTimeout>
function reveal() {
  scrolling.value = true
  clearTimeout(timer)
  timer = setTimeout(() => scrolling.value = false, 1100)
}
watch(line, reveal, { immediate: true })
onUnmounted(() => clearTimeout(timer))
function here() {
  const tile = current.value
  return { board: source(tile), id: tile.post.id, page: tile.page, offset: tile.top - props.viewport.top }
}
async function jump(target: string | (GalleryPosition & { board: string }), returning = false) {
  if (props.busy) return
  const from = { ...here(), time: +date(current.value) }
  message.value = ''
  const tile = typeof target !== 'string' && props.all.find(t => t.post.id === target.id && source(t) === target.board)
  if (tile && typeof target !== 'string') {
    window.scrollBy({ top: tile.top - props.viewport.top - target.offset, behavior: 'instant' })
  } else {
    const error = typeof target === 'string' ? await props.seek?.(target) : await props.restoreMark(target)
    if (error) {
      message.value = error
      return
    }
  }
  origin.value = returning ? undefined : origin.value ?? from
}
const ascending = computed(() => props.order === 'id' || props.order === 'id_asc')
</script>

<template>
  <div v-show="!hidden && !moving" class="markers" role="presentation">
    <span v-for="flag in flags" :key="flag.index" class="chapter" aria-hidden="true"
      :style="{ top: flag.top + 'px', rotate: (flag.seed % 5 - 2) + 'deg', scale: .96 + flag.seed % 9 / 100 }">
      <svg viewBox="0 0 16 8" class="pen"><path :d="strokes[flag.seed % strokes.length]" /></svg>
      <span>{{ flag.text }}</span>
    </span>
    <svg v-for="drawing in drawings" :key="drawing.key + drawing.motif" class="pen sketch"
      :class="{ love: drawing.priority === 0, prize: drawing.priority === 2 }"
      :style="{ top: drawing.top + 'px', rotate: (drawing.seed % 17 - 8) + 'deg' }"
      aria-hidden="true" viewBox="0 0 16 32">
      <path :d="sketches[drawing.motif]" pathLength="1" />
    </svg>
    <button type="button" class="margin" :class="{ removing }" aria-label="Bookmark this position"
      @selectstart.prevent
      @click="!$event.detail && !busy && markAt(header + 1)" @pointerdown="pressMargin" @pointerenter="moveMargin" @pointermove="moveMargin"
      @pointerup="releaseMargin" @pointercancel="cancelPress" @pointerleave="hoverY = undefined; cancelPress()"
      @contextmenu.prevent>
      <Transition name="tip">
        <span v-if="removing" class="remove-tip" aria-hidden="true" :style="{ top: removing.top + 'px' }">Remove bookmark</span>
      </Transition>
      <span v-if="!removing && guide !== undefined" class="guide" :style="{ top: guide + 'px', scale: guideScale + ' 1' }" />
    </button>
    <span v-for="item in visibleMarks" :key="item.mark.key" class="bookmark" :style="{ top: item.top + 'px' }">
      <span>Bookmark</span>
      <svg viewBox="0 0 42 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
        <path d="M3 21Q8 5 38 6M28 2L39 6 30 14" />
      </svg>
    </span>
    <ArchiveSpine v-if="current" :bounds="bounds" :readout="label(current)" :scrolling="scrolling"
      :origin="returnTime" :bookmarks="marks" :curve-time="curveTime" :scroll-range="scrollRange"
      @return-to-origin="origin && jump(origin, true)" @go-to-bookmark="jump" @remove-bookmark="update('DELETE', $event)"
      :columns="chapterColumns" :current="+date(current)" :chronological="chronological" :ascending="ascending"
      :busy="busy" :jump="showScrubber ? jump : undefined" />
    <span class="visually-hidden" role="status">{{ busy ? 'Loading archive posts' : '' }}</span>
    <button v-if="message" class="button stamp" @click="message = ''">{{ message }} ×</button>
  </div>
</template>

<style scoped>
.markers {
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
  cursor: none;
  touch-action: pan-y;
  pointer-events: auto;
  -webkit-touch-callout: none;
  -webkit-user-select: none;
  user-select: none;
}
@media (max-width: 1024px) { .margin { width: var(--margin); } }
.margin.removing { cursor: pointer; }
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
.guide {
  pointer-events: none;
  transform-origin: 12.5% center;
  position: absolute;
  right: 0;
  width: var(--margin);
  display: grid;
  justify-items: center;
  color: hsl(var(--aer));
  z-index: 1;
}
.chapter, .bookmark {
  position: absolute;
  right: 100%;
  width: var(--margin);
  display: grid;
  justify-items: center;
  color: hsl(var(--text-muted));
  font-size: var(--type-label);
  font-style: italic;
  text-transform: uppercase;
  container-type: inline-size;
}
.guide::before {
  content: '';
  width: 75%;
  border-top: 1px solid currentColor;
  transform: rotate(-5deg);
  margin-bottom: var(--space-1);
}
.pen {
  width: var(--margin);
  fill: none;
  stroke: currentColor;
  stroke-width: 1.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.sketch {
  position: absolute;
  right: 100%;
  translate: 0 -50%;
  color: hsl(var(--text-muted));
}
.sketch.love { color: hsl(var(--primary-light)); }
.sketch.prize { color: hsl(var(--lux)); }
@media (prefers-reduced-motion: no-preference) {
  html:not(.reduce-motion) .love path {
    stroke-dasharray: 1;
    animation: draw-heart var(--dur-spring) var(--ease-out-soft);
  }
}
@keyframes draw-heart { from { stroke-dashoffset: 1; } }
.chapter {
  font-family: 'Chalkboard SE', 'Comic Sans MS', cursive;
  transform-origin: top center;
}
.chapter span {
  writing-mode: vertical-rl;
  line-height: 1;
  transform: rotate(180deg);
  white-space: nowrap;
}
.bookmark {
  transform: translateY(calc(-1 * var(--space-1))) rotate(-4deg);
  color: hsl(var(--aer));
  background: hsl(var(--compl-background));
  text-align: center;
  font: bold italic var(--type-meta) 'Chalkboard SE', cursive;
  text-transform: none;
}
.bookmark svg { width: 100%; grid-row: 1; }
@container (max-width: 39px) {
  .bookmark span { display: none; }
}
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
