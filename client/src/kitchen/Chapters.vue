<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
import { onClickOutside } from '@vueuse/core'
import { holdDelay } from '@/modules/controls'
import SpineReadout from './SpineReadout.vue'
import type { ArchiveRange } from './archiveRange'
import ArchiveSpine from './ArchiveSpine.vue'
import type { GalleryPosition, Tile } from '@/modules/galleryLayout'
import { galleryChapters } from '@/modules/devMode'

const props = defineProps<{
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
  seek?: (target: string | GalleryPosition) => Promise<string | undefined>
}>()

const panel = ref<HTMLElement>()
const open = ref(false)
const scrolling = ref(true)
const chapters = ref(true)
const scrub = ref(true)
const columns = ref(false)
const bookmark = shallowRef<GalleryPosition & { within: number }>()
const origin = shallowRef<GalleryPosition & { time: number }>()
const message = ref('')
const chosenDate = ref('')
const unit = ref('Auto')
const line = computed(() => Math.max(0, props.viewport.top + props.header))
const current = computed(() => {
  let anchor: Tile | undefined
  for (const tile of props.screen) {
    if (tile.top <= line.value && (!anchor || tile.top >= anchor.top)) anchor = tile
  }
  return anchor ?? props.screen[0]
})
const marked = computed(() => bookmark.value && props.all.find(t => t.post.id === bookmark.value?.id))
const markTop = computed(() => marked.value && bookmark.value
  ? marked.value.top + marked.value.height * bookmark.value.within : undefined)
const hoverY = ref<number>()
const guide = computed(() => hoverY.value === undefined ? undefined : props.viewport.top + hoverY.value)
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
  bookmark.value = {
    id: tile.post.id, page: tile.page, offset: tile.top - props.viewport.top,
    within: Math.max(0, Math.min(1, (y - tile.top) / tile.height))
  }
  hoverY.value = undefined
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
  if (e.pointerType === 'mouse') hoverY.value = e.clientY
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
  if (unit.value !== 'Auto') return unit.value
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
  if (!chapters.value) return []
  const result: { top: number; text: string; index: number }[] = []
  let last = -Infinity
  for (const tile of props.screen) {
    const previous = props.all[tile.index - 1]
    if (tile.top - last < 116 || (markTop.value !== undefined && Math.abs(tile.top - markTop.value) < 116)) continue
    const text = label(tile, true)
    if (!text || (previous && text === label(previous, true))) continue
    result.push({ top: tile.top, text, index: tile.index })
    last = tile.top
  }
  return result
})
let timer: ReturnType<typeof setTimeout>
function reveal() {
  scrolling.value = true
  clearTimeout(timer)
  timer = setTimeout(() => scrolling.value = false, 1100)
}
watch(line, reveal, { immediate: true })
onUnmounted(() => clearTimeout(timer))
onClickOutside(panel, () => open.value = false)
function here(): GalleryPosition {
  const tile = current.value
  return { id: tile.post.id, page: tile.page, offset: tile.top - props.viewport.top }
}
async function jump(target: string | GalleryPosition, returning = false) {
  if (props.busy) return
  const from = { ...here(), time: +date(current.value) }
  open.value = false
  message.value = ''
  const tile = typeof target !== 'string' && props.all.find(t => t.post.id === target.id)
  if (tile && typeof target !== 'string') {
    window.scrollBy({ top: tile.top - props.viewport.top - target.offset, behavior: 'instant' })
  } else if (props.seek) {
    message.value = await props.seek(target) ?? ''
    if (message.value) return
  } else return
  origin.value = returning ? undefined : origin.value ?? from
}
const minDate = computed(() => new Date(props.bounds?.start ?? Date.UTC(2005, 0, 1)).toISOString().slice(0, 10))
const maxDate = computed(() => new Date(props.bounds?.end ?? Date.now()).toISOString().slice(0, 10))
const ascending = computed(() => props.order === 'id' || props.order === 'id_asc')
</script>

<template>
  <div v-show="!hidden && !moving" class="markers" role="presentation">
    <span v-for="flag in flags" :key="flag.index" class="chapter" :style="{ top: flag.top + 'px' }" aria-hidden="true">
      <span>{{ flag.text }}</span>
    </span>
    <div class="margin" aria-hidden="true" @pointerdown="pressMargin" @pointermove="moveMargin"
      @pointerup="releaseMargin" @pointercancel="cancelPress" @pointerleave="hoverY = undefined; cancelPress()"
      @contextmenu.prevent>
      <span v-if="guide !== undefined" class="guide" :style="{ top: guide + 'px' }" />
    </div>
    <span v-if="markTop !== undefined" class="bookmark" :style="{ top: markTop + 'px' }">
      <span>Last read!</span>
      <svg viewBox="0 0 42 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
        <path d="M3 21Q8 5 38 6M28 2L39 6 30 14" />
      </svg>
    </span>
    <ArchiveSpine v-if="seek && (scrub || busy) && current && !open"
      :bounds="bounds" :readout="label(current)" :scrolling="scrolling"
      :origin="origin?.time" @return-to-origin="origin && jump(origin, true)"
      :columns="columns" :current="+date(current)" :ascending="ascending" :busy="busy" :jump="jump" />
    <SpineReadout v-else-if="current && !open" :position="35" :date="chronological ? +date(current) : undefined" :visible="scrolling" :text="label(current)" />
    <div ref="panel" class="dock" @keydown.esc.stop="open = false">
      <div class="row">
        <span class="visually-hidden" role="status">{{ busy ? 'Loading archive posts' : '' }}</span>
        <button v-if="message" class="button stamp" @click="message = ''">{{ message }} ×</button>
        <button class="ribbon" :disabled="busy" type="button" aria-label="Gallery chapters" :aria-expanded="open" @click="open = !open">栞</button>
      </div>
      <div v-if="open" class="options">
        <label><input v-model="chapters" type="checkbox"> Chapters</label>
        <select v-if="chronological" v-model="unit" aria-label="Chapter interval" class="button button-m">
          <option v-for="item in ['Auto', 'Hour', 'Day', 'Month', 'Year']" :key="item" :value="item">{{ item }}</option>
        </select>
        <label v-if="seek && minDate !== maxDate"><input v-model="scrub" type="checkbox"> Archive</label>
        <label v-if="seek && minDate !== maxDate && scrub"><input v-model="columns" type="checkbox"> Calendar columns</label>
        <form v-if="seek && minDate !== maxDate" @submit.prevent="jump(chosenDate)">
          <input v-model="chosenDate" required type="date" class="button button-m" aria-label="Jump to date"
            :min="minDate" :max="maxDate">
          <button class="button button-m" :disabled="busy">Go</button>
        </form>
        <button v-if="origin" class="button button-m" @click="jump(origin, true)">Return to previous spot</button>
        <button class="button button-m" @click="bookmark = { ...here(), within: 0 }; open = false">Mark here</button>
        <button v-if="bookmark" class="button button-m" @click="jump(bookmark)">Go to last read</button>
        <button v-if="bookmark" class="button button-m" @click="bookmark = undefined">Remove mark</button>
        <button class="button button-quiet" @click="galleryChapters = false">Exit prototype</button>
      </div>
    </div>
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
  right: 100%;
  width: var(--space-5);
  cursor: crosshair;
  touch-action: pan-y;
  pointer-events: auto;
  -webkit-touch-callout: none;
  user-select: none;
}
@media (max-width: 1024px) { .margin { width: var(--margin); } }
.guide {
  position: absolute;
  right: 0;
  width: var(--margin);
  display: grid;
  justify-items: center;
  color: var(--ink-tint);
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
.guide::before, .chapter::before {
  content: '';
  width: 75%;
  border-top: 1px solid currentColor;
  transform: rotate(-5deg);
  margin-bottom: var(--space-1);
}
.chapter span {
  writing-mode: vertical-rl;
  line-height: 1;
  transform: rotate(180deg);
  white-space: nowrap;
}
.bookmark {
  transform: translateY(calc(-1 * var(--space-1))) rotate(-4deg);
  color: var(--ink-tint);
  background: hsl(var(--compl-background));
  text-align: center;
  font: bold italic var(--type-meta) 'Chalkboard SE', cursive;
  text-transform: none;
}
.bookmark svg { width: 100%; grid-row: 1; }
@container (max-width: 39px) {
  .bookmark span { writing-mode: vertical-rl; white-space: nowrap; font-size: var(--type-label); }
}
.dock {
  position: fixed;
  top: calc(var(--header-bottom) + var(--space-3));
  right: var(--space-3);
  display: grid;
  justify-items: end;
  gap: var(--space-2);
}
.row { max-width: calc(100vw - var(--space-6)); display: flex; flex-wrap: wrap-reverse; justify-content: end; align-items: center; gap: var(--space-2); }
.stamp, .options {
  background: hsl(var(--surface-sunken) / 94%);
  color: hsl(var(--neutral-light));
  box-shadow: var(--popout-shadow);
  border-radius: var(--radius-m);
  padding: var(--space-2) var(--space-3);
  font-variant-numeric: tabular-nums;
}
.stamp:empty { display: none; }
.ribbon, .options, button.stamp { pointer-events: auto; }
.ribbon {
  flex-shrink: 0;
  width: var(--size-l);
  height: var(--size-l);
  background: var(--primary-gradient);
  color: hsl(var(--surface-sunken));
  font-size: var(--type-heading);
  font-weight: 700;
  padding-bottom: var(--space-2);
  cursor: pointer;
  clip-path: polygon(10% 0, 90% 0, 90% 100%, 50% 80%, 10% 100%);
}
.ribbon:focus-visible { background: hsl(var(--neutral-light)); }
.options {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  max-height: 60dvh;
  overflow: auto;
}
.options label { display: flex; align-items: center; gap: var(--space-2); min-height: var(--size-m); }
.options input { accent-color: hsl(var(--primary-light)); }
@media (max-width: 1024px) {
  .dock { top: calc(var(--safe-top) + var(--size-l) + var(--space-3)); right: var(--space-1); }
  .ribbon:not([aria-expanded="true"]):not(:focus-visible) {
    clip-path: polygon(35% 12%, 95% 12%, 95% 80%, 65% 65%, 35% 80%);
    padding-left: var(--space-3);
    font-size: var(--type-meta);
  }
}
</style>
