<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, shallowRef, watch } from 'vue'
import { numberTicks, rankAt, tickActivity, type CollectionAxis } from './collectionAxis'
import type { Bookmark } from './galleryBookmarks'
import type { ArchiveRange } from './archiveRange'
import SpineDate from './SpineDate.vue'
import SpineNumber from './SpineNumber.vue'
import SpineReadout from './SpineReadout.vue'
import { onClickOutside, useWindowSize } from '@vueuse/core'

const props = defineProps<{
  collection?: CollectionAxis
  readout: string
  scrolling: boolean
  bounds?: ArchiveRange
  origin?: number
  bookmarks: Bookmark[]
  curveTime?: number
  scrollRange: number
  chronological: boolean
  enabled: boolean
  interactive: boolean
  current: number
  ascending: boolean
  busy: boolean
  jump?: (date: string) => Promise<void>
}>()
const emit = defineEmits<{ returnToOrigin: []; goToBookmark: [mark: Bookmark]; removeBookmark: [mark: Bookmark, event: MouseEvent] }>()
const fallback = { start: Date.UTC(2005, 0, 1), end: Date.now() }
const range = shallowRef(props.bounds ?? fallback)
const span = computed(() => Math.max(1, range.value.end - range.value.start))
const clamp = (n: number) => Math.min(range.value.end, Math.max(range.value.start, n))
interface Drag {
  id: number
  x: number
  y: number
  directionX: number
  directionY: number
  date: number
  pull: number
  cancelling: boolean
  touch: boolean
  height: number
  viewport: number
}
const drag = shallowRef<Drag>()
const maxPull = 192
const lineLength = computed(() => {
  const d = drag.value
  if (!d) return '0px'
  const gap = d.touch ? 32 : 12
  return Math.max(0, Math.min(window.innerWidth - 8, window.innerWidth - d.x + gap)) + 'px'
})
// A released pointer no longer owns the ruler, but the pending jump owns
// the handle until the gallery has either restored its anchor or failed.
const pending = shallowRef<{ date: number; position: string }>()
const loading = computed(() => props.busy || !!pending.value)
const selected = computed(() => drag.value?.date ?? pending.value?.date ?? clamp(Number.isFinite(props.current) ? props.current : range.value.end))
const curveDate = computed(() => drag.value || pending.value || props.curveTime === undefined
  ? selected.value : clamp(props.curveTime))
const { height: viewportHeight } = useWindowSize()
const dayMs = 86400000
const numbered = computed(() => props.collection && !props.collection.dates)
const unit = computed(() => numbered.value ? 1 : dayMs)
function counter(value: number) {
  const axis = props.collection
  if (!axis) return ''
  return (axis.kind === 'favorites' ? '#' : 'p. ') + rankAt(axis, value) + ' / ' + axis.count
}
const reserve = computed(() => {
  const axis = props.collection
  if (axis) return (axis.kind === 'favorites' ? '#' : 'p. ') + axis.count + ' / ' + axis.count
  return props.readout.startsWith('★') ? '★ -00000' : '#0000000'
})
const readoutProps = computed(() => ({
  text: props.readout, reserve: reserve.value, datedCount: !!props.collection?.dates,
  date: props.chronological && !numbered.value ? props.current : undefined
}))
// Limit travel by both the scrollable distance and calendar resolution.
// Keep the grip usable on very short archives, independent of tick count.
const railHeight = computed(() => Math.min(viewportHeight.value / 2,
  Math.max(72, Math.min(props.scrollRange / 8, span.value / unit.value * 7))))
function overview(time: number) {
  const ratio = (clamp(time) - range.value.start) / span.value
  return viewportHeight.value / 2 + (props.ascending ? ratio - .5 : .5 - ratio) * railHeight.value
}
const position = computed(() => pending.value?.position ?? (drag.value
  ? drag.value.y + 'px'
  : overview(curveDate.value) + 'px'))
const iso = (value: number) => numbered.value ? String(Math.round(value)) : new Date(value).toISOString().slice(0, 10)
const singleDay = computed(() => iso(range.value.start) === iso(range.value.end))
const hasRail = computed(() => props.enabled && props.interactive && !!props.jump && !singleDay.value && Number.isFinite(props.current))
const title = computed(() => numbered.value ? counter(selected.value) : new Date(selected.value).toLocaleDateString('en-GB', {
  timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric'
}))
const monthName = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })
function extentAt(pull: number) {
  const width = span.value
  const closest = Math.min(10 * unit.value, Math.max(unit.value, width / 12))
  // Equal horizontal distances multiply the scale by the same factor.
  const progress = Math.max(0, Math.min(1, (pull - 8) / (maxPull - 8)))
  return width * (Math.min(width, closest) / width) ** progress
}

const rail = ref<HTMLElement>()
const stopLayer = ref<HTMLElement>()
const expanded = ref<string>()
const formatter = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })
const points = computed(() => {
  const list: { key: string; time: number | null; mark?: Bookmark }[] =
    props.bookmarks.map(mark => ({ key: mark.key, mark, time: mark.time }))
  if (props.collection?.resume && props.jump) list.push({ key: 'resume', time: props.collection.resume })
  if (props.origin !== undefined) list.unshift({ key: 'origin', time: props.origin })
  return list.map(point => ({
    ...point, label: point.key === 'resume' ? 'Last read · ' + counter(point.time!) : point.time !== null && Number.isFinite(point.time)
      ? numbered.value ? counter(point.time) : formatter.format(point.time) : point.mark ? 'Bookmark' : 'Return'
  }))
})
const stops = computed(() => {
  const d = drag.value
  return points.value.flatMap(point => {
    const time = point.time ?? NaN
    let y = viewportHeight.value / 2
    if (Number.isFinite(time)) {
      y = overview(time)
      if (d) {
        y = d.y + (time - d.date) * d.height / extentAt(d.pull) * (props.ascending ? 1 : -1)
        if (y < 0 || y > d.viewport) return []
      }
    }
    return [{ ...point, y }]
  })
})
const activeStop = computed(() => stops.value.find(stop => stop.key === expanded.value))
const nearby = computed(() => {
  const active = activeStop.value
  return active ? stops.value.filter(stop => Math.abs(stop.y - active.y) < 48).sort((a, b) => a.y - b.y) : []
})
let dismissTimer: ReturnType<typeof setTimeout>
function dismiss() {
  clearTimeout(dismissTimer)
  expanded.value = undefined
}
function delayDismiss() {
  clearTimeout(dismissTimer)
  dismissTimer = setTimeout(() => {
    if (!stopLayer.value?.querySelector('.choices :focus-visible')) dismiss()
  }, 3500)
}
function closeChoices() {
  stopLayer.value?.querySelector<HTMLButtonElement>('.stop[aria-expanded="true"]')?.focus({ preventScroll: true })
  dismiss()
}
function activate(key: string, keyboard = false) {
  if (loading.value || drag.value) return
  const stop = nearby.value.find(item => item.key === key)
  if (stop) {
    dismiss()
    if (stop.key === 'resume') void props.jump?.(String(stop.time))
    else if (stop.mark) emit('goToBookmark', stop.mark)
    else emit('returnToOrigin')
  } else {
    expanded.value = key
    delayDismiss()
    if (keyboard) void nextTick(() => stopLayer.value?.querySelector<HTMLButtonElement>('.choices button')?.focus({ preventScroll: true }))
  }
}
onClickOutside(stopLayer, dismiss)
watch([() => props.origin, () => props.bookmarks, () => props.busy], dismiss)
watch(() => props.scrolling, scrolling => { if (scrolling) dismiss() })
onUnmounted(dismiss)

// A stop can sit directly over the grip. A tap opens its pill, but a drag
// from that same point still belongs to the archive.
let touch: PointerEvent | undefined
function pressStop(e: PointerEvent) {
  if (!rail.value || expanded.value || e.button !== 0 || !e.isPrimary) return
  const grip = rail.value.querySelector('.handle')?.getBoundingClientRect()
  if (!grip || e.clientY < grip.top || e.clientY > grip.bottom) return
  touch = e
  const button = e.currentTarget as HTMLElement
  button.setPointerCapture(e.pointerId)
}
function moveStop(e: PointerEvent) {
  if (!touch || touch.pointerId !== e.pointerId || !rail.value) return
  if (Math.hypot(e.clientX - touch.clientX, e.clientY - touch.clientY) < 5) return
  grab(touch, rail.value)
  touch = undefined
  move(e)
}

// Keep the released scale alive through the reverse wave, including
// subdivisions that don't exist at the default archive zoom.
const closing = shallowRef<Drag>()
watch(drag, (next, previous) => {
  closing.value = next ? undefined : previous
}, { flush: 'sync' })

watch(hasRail, enabled => {
  if (!enabled) {
    drag.value = undefined
    closing.value = undefined
    touch = undefined
  }
})

// A press released before Vue paints the shade has no leave transition.
watch(closing, value => {
  if (value && !rail.value?.querySelector('.shade')) closing.value = undefined
})

// A late endpoint must not change the sensitivity or reproject the reverse wave.
watch([() => props.bounds, () => !!drag.value || !!closing.value || !!pending.value], ([bounds, frozen]) => {
  if (!frozen) range.value = bounds ?? fallback
})

// The pointer sensitivity and the tick positions share one time scale.
// Generate only visible calendar boundaries, keeping each tick keyed by date
// as finer divisions fade into the gaps between the existing ones.
const ticks = computed(() => {
  const viewport = viewportHeight.value
  const d = drag.value || closing.value || {
    date: curveDate.value, pull: 0, viewport, height: railHeight.value,
    y: overview(curveDate.value)
  }
  const extent = extentAt(d.pull)
  const px = d.height / extent
  // Keep the selected instant at the physical pointer, even beyond the
  // resting rail. Clip the dates, never the pointer, at the archive ends.
  const above = d.y
  const below = d.viewport - above
  const lower = Math.max(range.value.start, d.date - (props.ascending ? above : below) / px)
  const upper = Math.min(range.value.end, d.date + (props.ascending ? below : above) / px)
  if (numbered.value) return numberTicks(lower, upper, px, d.date, d.y, viewport)
  const first = new Date(lower)
  const result = []
  const fade = (space: number, threshold: number) => Math.min(1, Math.max(0, (space - threshold) / threshold))
  // Board searches resolve to a UTC day.
  const dayPixels = dayMs * px
  const days = dayPixels * 15 > 3
  const months = 28 * dayMs * px > 3
  // Quarter boundaries supply the short ticks between years at overview.
  const step = months ? 1 : 3
  let t = Date.UTC(first.getUTCFullYear(), Math.floor(first.getUTCMonth() / step) * step, days ? first.getUTCDate() : 1)
  while (t <= upper) {
    const date = new Date(t)
    const year = date.getUTCFullYear()
    const month = date.getUTCMonth()
    const day = date.getUTCDate()
    const annual = month === 0 && day === 1
    const monthly = day === 1
    const major = monthly ? month % 3 === 0 : day % 5 === 0 && day <= 25
    const spacing = dayMs * px * (annual ? 365 : monthly ? 28 : 1)
    const y = d.y + (t - d.date) * px * (props.ascending ? 1 : -1)
    const text = annual ? year : monthly ? monthName.format(date) : day
    const interval = major && !monthly ? (day === 15 ? 15 : 5) : 1
    const next = days ? t + dayMs : Date.UTC(year, month + step, 1)
    const dates = props.collection?.dates
    const strength = dates ? .4 + .6 * Math.min(1, Math.log2(1 + tickActivity(dates, props.ascending, t, next)) / 4) : 1
    const alpha = annual ? 1 : Math.max(monthly && major ? .6 : 0, fade(spacing * interval, 3))
    // Keep sparse reference labels until adjacent dates have room.
    const density = annual ? (year % 5 ? fade(spacing, 17) : 1)
      : Math.max(fade(spacing, 18), major ? fade(spacing, monthly ? 7 : 5) : 0)
    const label = density * fade(Math.abs(t - d.date) * px, 6)
    const distance = Math.abs(y - d.y)
    const wave = distance / Math.max(above, below, 1)
    const curve = (1 + Math.cos(Math.PI * Math.min(1, distance / 36))) / 2
    if (t >= lower && alpha > 0) result.push({ t, text, alpha: alpha * strength, label, annual, monthly, major,
      top: y + 'px', wave, curve })
    t = next
  }
  return result
})
function grab(e: PointerEvent, target = e.currentTarget as HTMLElement) {
  if (loading.value || drag.value || !e.isPrimary || e.button !== 0) return
  dismiss()
  target.setPointerCapture(e.pointerId)
  drag.value = {
    id: e.pointerId, x: e.clientX, y: e.clientY, directionX: 0, directionY: 0,
    date: selected.value, pull: 0, cancelling: false, touch: e.pointerType === 'touch', height: railHeight.value, viewport: window.innerHeight
  }
}

// Suppress the minor component within 25° of either axis. Ease it back
// toward the diagonal so a deliberate diagonal gesture can still do both.
const lockRatio = Math.tan(25 * Math.PI / 180)
function weight(primary: number, secondary: number) {
  const ratio = Math.abs(primary) / Math.max(Math.abs(secondary), Number.EPSILON)
  const t = Math.min(1, Math.max(0, (ratio - lockRatio) / (1 - lockRatio)))
  return t * t * (3 - 2 * t)
}
function move(e: PointerEvent) {
  const d = drag.value
  if (!d || d.id !== e.pointerId) return
  const dx = d.x - e.clientX
  const dy = e.clientY - d.y
  // Smooth the angle, never the displacement. Include every subpixel
  // immediately so the calendar and hairline advance in the same frame.
  const length = Math.hypot(dx, dy)
  if (!length) return
  // A clean right-angle turn starts a new stroke without a sticky first step.
  const turn = (dx === 0 && d.directionX > d.directionY) || (dy === 0 && d.directionY > d.directionX)
  const memory = turn ? 0 : Math.exp(-length / 4)
  const directionX = memory * d.directionX + (1 - memory) * Math.abs(dx) / length
  const directionY = memory * d.directionY + (1 - memory) * Math.abs(dy) / length
  const zoomWeight = weight(directionX, directionY)
  const timeWeight = weight(directionY, directionX)
  // Keep the distance beyond full zoom so reversing out of cancel
  // returns to the same scale before it starts zooming out again.
  const limit = maxPull
  const travel = Math.min(1, window.innerWidth / 390)
  const pull = Math.min(limit + 72, Math.max(0, d.pull + dx * zoomWeight / travel))
  const cancelling = pull >= limit + (d.cancelling ? 40 : 56)
  const extent = extentAt((Math.min(pull, limit) + Math.min(d.pull, limit)) / 2)
  // At overview speed the pointer travels across the archive. Zooming in
  // adds a small counter-scroll so ticks travel underneath the pointer.
  const gain = 1 + 0.35 * (1 - extent / span.value)
  const delta = cancelling || d.cancelling ? 0 : dy * timeWeight * gain * extent / d.height * (props.ascending ? 1 : -1)
  drag.value = { ...d, pull, cancelling, x: e.clientX, y: e.clientY, directionX, directionY, date: clamp(d.date + delta) }
}
async function release(e: PointerEvent) {
  if (drag.value?.id !== e.pointerId) return
  move(e)
  if (drag.value.cancelling) {
    drag.value = undefined
    return
  }
  const target = iso(selected.value)
  if (target !== iso(Number.isFinite(props.current) ? props.current : range.value.end)) {
    pending.value = { date: selected.value, position: position.value }
  }
  drag.value = undefined
  if (!pending.value) return
  try {
    await props.jump?.(target)
  } finally {
    pending.value = undefined
  }
}
function key(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    drag.value = undefined
    return
  }
  if (drag.value || loading.value) return
  const currentIso = iso(Number.isFinite(props.current) ? props.current : range.value.end)
  const jumpTo = (value: number) => {
    const target = iso(value)
    if (target !== currentIso) void props.jump?.(target)
  }
  if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault()
    const first = (e.key === 'Home') === props.ascending
    jumpTo(first ? range.value.start : range.value.end)
    return
  }
  if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return
  e.preventDefault()
  const direction = (e.key === 'ArrowDown') === props.ascending ? 1 : -1
  const step = numbered.value ? (e.shiftKey || span.value <= 20 ? 1 : 10) : (e.shiftKey ? 1 : 30) * dayMs
  jumpTo(clamp(selected.value + direction * step))
}
</script>

<template>
  <SpineReadout v-if="enabled && !hasRail" :visible="scrolling && !expanded" v-bind="readoutProps" />
  <div v-if="hasRail" ref="rail" class="rail archive-rail"
    :class="{ active: drag, closing, loading, tracking: drag, cancelling: drag?.cancelling,
      lifted: drag && (drag.touch || drag.x < 190), below: drag && drag.y < (drag.touch || drag.x < 190 ? 124 : 60) }"
    :style="{ '--position': position, '--rail-height': railHeight + 'px', '--reach': lineLength }"
    role="slider" tabindex="0" :aria-busy="loading" :aria-disabled="loading" aria-orientation="vertical" :aria-label="numbered ? (collection?.kind === 'favorites' ? 'Favorite number' : 'Pool page') : 'Archive date'"
    :aria-valuemin="range.start" :aria-valuemax="range.end" :aria-valuenow="selected" :aria-valuetext="drag?.cancelling ? 'Release to cancel' : title"
    @pointerdown.stop="grab" @pointermove.stop="move" @pointerup.stop="release"
    @lostpointercapture="drag = undefined" @pointercancel="drag = undefined" @keydown.stop="key">
    <i class="handle" />
    <div class="ruler" aria-hidden="true">
      <Transition name="spine" @after-leave="closing = undefined">
        <div v-if="drag" class="shade" />
      </Transition>
      <div class="ticks">
        <div v-for="tick in ticks" :key="tick.t" class="tick"
          :class="{ annual: tick.annual, monthly: tick.monthly, major: tick.major }"
          :style="{ top: tick.top, opacity: tick.alpha, '--curve': tick.curve, '--wave': tick.wave }">
          <span><span :style="{ opacity: tick.label }">{{ tick.text }}</span></span>
        </div>
      </div>
      <div class="hairline">
        <strong class="date-pill">
          <svg class="tug" :class="{ tucked: drag && drag.pull >= 28 }" width="14" height="14" viewBox="0 0 16 16" fill="none">
            <path d="M8 3 3 8l5 5M14 3 9 8l5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <SpineDate v-if="!numbered" :value="selected" />
          <SpineNumber v-if="collection" :text="drag || pending ? counter(selected) : readout" :reserve="reserve" />
          <small :class="{ offered: drag && drag.pull >= maxPull && !drag.cancelling }">← Cancel</small>
        </strong>
        <strong class="release-pill">× Release to cancel</strong>
      </div>
      <SpineReadout v-if="!drag && !loading && !expanded && !closing"
        :visible="scrolling" v-bind="readoutProps" />
    </div>
  </div>
  <div ref="stopLayer" class="stops" :class="{ open: expanded, standalone: !hasRail }">
    <TransitionGroup name="mark" :css="!drag && !closing" appear>
      <button v-for="stop in stops" :key="stop.key" type="button" class="stop"
        :class="{ bookmark: stop.mark || stop.key === 'resume', coincident: stops[0].key === 'origin' && Math.abs(stop.y - stops[0].y) < 4 }"
        :aria-expanded="expanded === stop.key" :style="{ top: stop.y + 'px' }"
        :aria-label="stop.key === 'resume' ? stop.label : (stop.mark ? 'Bookmark ' : 'Return to ') + stop.label"
        :disabled="!!drag || loading" @pointerdown.stop="pressStop" @pointermove="moveStop"
        @lostpointercapture="touch = undefined" @keydown.esc.stop="dismiss" @click.stop="activate(stop.key, $event.detail === 0)" />
    </TransitionGroup>
    <Transition name="pill">
      <div v-if="activeStop" class="choices" :style="{ top: activeStop.y + 'px' }"
        @scroll="delayDismiss" @focusout="delayDismiss" @keydown.esc.stop="closeChoices">
        <div v-for="stop in nearby" :key="stop.key" class="choice" :class="{ bookmark: stop.mark || stop.key === 'resume' }">
          <button type="button" @click.stop="activate(stop.key)">
            <Icon v-if="!stop.mark && stop.key !== 'resume'" name="ui-arrow-left" class="return-icon" />
            {{ stop.label }}<template v-if="nearby.length > 1 && stop.mark"> · #{{ stop.mark.id }}</template>
          </button>
          <button v-if="stop.mark" type="button" :aria-label="'Remove bookmark ' + stop.label"
            @click.stop="dismiss(); emit('removeBookmark', stop.mark, $event)">×</button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.rail {
  --settle: calc(var(--dur-spring) + var(--dur-snap));
  position: fixed;
  inset: calc(50dvh - var(--rail-height) / 2) 0 auto auto;
  height: var(--rail-height);
  width: var(--size-l);
  pointer-events: none;
  user-select: none;
  touch-action: none;
  color: hsl(var(--neutral-light));
}
/* Neither pointer nor scroll positions interpolate. Only reveal horizontally. */

.handle {
  z-index: 1;
  position: fixed;
  right: 0;
  top: var(--position);
  transform: translateY(-50%);
  width: var(--size-l);
  height: calc(var(--size-l) * 1.5);
  display: grid;
  align-items: center;
  justify-items: end;
  pointer-events: auto;
  cursor: grab;
  touch-action: none;
}
.active .handle { cursor: grabbing; }
.loading .handle { cursor: progress; }
/* Keep the active line in place and run the loading highlight along it. */
.rail.loading .hairline {
  width: var(--size-m);
  height: 3px;
  background: linear-gradient(90deg, hsl(var(--primary-dark)), hsl(var(--primary-light)) 35%,
    hsl(var(--neutral-light)) 50%, hsl(var(--primary-light)) 65%, hsl(var(--primary-dark))) 0 0 / 200% 100%;
  animation: scan-line var(--settle) ease-in-out infinite alternate;
  transition-delay: 0s;
}
@keyframes scan-line { to { background-position: 100% 0; } }
.tick::after, .hairline, .stop::before { border-radius: 999px 0 0 999px; }
.rail, .stop { --rest-length: var(--space-4); }
@media (max-width: 1024px) {
  .rail, .stop { --rest-length: var(--space-3); }
}
.stops { display: contents; }
/* Leave room for overlay scrollbars. Classic scrollbars already reserve a gutter. */
.standalone .stop { right: var(--space-2); }
.standalone .choices { right: var(--space-4); }
.stop, .choice { --mark: var(--primary-dark); }
.stop.bookmark, .choice.bookmark { --mark: var(--aer); }
.stop {
  position: fixed;
  z-index: 2;
  right: 0;
  touch-action: pan-y;
  transform: translateY(-50%);
  display: grid;
  align-items: center;
  justify-items: end;
  width: var(--size-l);
  height: var(--size-l);
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  pointer-events: auto;
  color: hsl(var(--surface-sunken));
}
.stop::before {
  content: '';
  position: absolute;
  right: 0;
  width: var(--rest-length);
  height: 2px;
  background: hsl(var(--mark));
  box-shadow: 0 1px 3px hsl(var(--surface-sunken));
  pointer-events: none;
  transform-origin: right;
  transition: transform var(--dur-spring) var(--ease-spring), box-shadow var(--dur-snap) var(--ease-out-soft);
}
.stop:disabled { pointer-events: none; opacity: 1; }
@media (hover: hover) {
  .stop:hover::before {
    transform: scaleX(1.7);
    box-shadow: 0 1px 3px hsl(var(--surface-sunken)), 0 0 6px hsl(var(--mark) / 55%);
  }
}
.choices {
  position: fixed;
  z-index: 3;
  right: var(--space-2);
  /* Apply centering outside the closing scale so the tick stays fixed. */
  translate: 0 -50%;
  max-height: 46dvh;
  overflow-y: auto;
  overscroll-behavior: contain;
  pointer-events: auto;
  display: grid;
  justify-items: end;
  gap: var(--space-1);
}
.pill-leave-active {
  pointer-events: none;
  transform-origin: right center;
  transition: opacity var(--dur-snap) var(--ease-out-soft);
}
.pill-leave-to { opacity: 0; }
@media (prefers-reduced-motion: no-preference) {
  html:not(.reduce-motion) .pill-leave-active {
    transition: scale var(--dur-glide) cubic-bezier(.45, 0, .6, 1),
      opacity var(--dur-snap) ease-in calc(var(--dur-glide) - var(--dur-snap));
  }
  html:not(.reduce-motion) .pill-leave-to { scale: .07 .045; }
}
.choice {
  display: flex;
  border-radius: 999px;
  background: hsl(var(--mark));
  transform-origin: right;
}
@media (prefers-reduced-motion: no-preference) {
  html:not(.reduce-motion) .choice { animation: unfold var(--dur-spring) var(--ease-spring); }
}
@keyframes unfold { from { transform: scale(.2); opacity: 0; } }
.choice button {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--size-l);
  min-width: var(--size-l);
  justify-content: center;
  border: none;
  padding-inline: var(--space-3);
  background: transparent;
  cursor: pointer;
  color: hsl(var(--surface-sunken));
  font-size: var(--type-meta);
  font-weight: 700;
}
.choice .return-icon {
  width: var(--space-4);
  height: var(--space-4);
  flex: none;
}
.choice.bookmark button:first-child::before {
  content: '';
  width: var(--space-4);
  height: var(--space-4);
  background: currentColor;
  mask: url('./bookmark.svg') center / contain no-repeat;
}
.stop.coincident.bookmark::before { right: var(--rest-length); }
.rail + .stops .stop { touch-action: none; }


.spine-enter-active {
  transition: opacity calc(var(--dur-spring) + var(--dur-glide)) var(--ease-out-soft);
}
.spine-leave-active {
  /* Let the outer ticks retract before fading the hairline and backdrop. */
  transition: opacity var(--dur-spring) ease-in-out var(--dur-glide);
}
.spine-enter-from, .spine-leave-to { opacity: 0; }
.ruler {
  position: fixed;
  inset: 0 0 0 auto;
  width: calc(var(--space-7) * 2);
  font-size: var(--type-label);
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px var(--space-1) hsl(var(--surface-sunken));
}
.shade {
  position: absolute;
  inset: 0 0 0 auto;
  width: min(94vw, calc(var(--space-7) * 9));
  background: radial-gradient(ellipse 100% 50% at right center,
    hsl(var(--surface-sunken) / 98%),
    hsl(var(--surface-sunken) / 93%) 24%,
    hsl(var(--surface-sunken) / 78%) 46%,
    hsl(var(--surface-sunken) / 45%) 66%,
    hsl(var(--surface-sunken) / 12%) 85%,
    hsl(var(--surface-sunken) / 0%));
}
.rail {
  --peek: var(--space-3);
  --readout-shift: -50%;
  --line-length: var(--rest-length);
  --caption: 0;
}
@media (max-width: 1024px) {
  .rail { --peek: var(--space-2); }
}
@media (hover: hover) {
  .rail:not(.active, .loading, .closing):has(.handle:hover) {
    --spread: 2;
    --line-length: var(--size-m);
    --caption: 1;
  }
}
.rail:focus-visible:not(.loading, .active, .closing) {
  --spread: 2;
  --line-length: var(--size-m);
  --caption: 1;
}
.rail.tracking {
  --line-length: var(--reach);
  --caption: 1;
}
.tracking .tick { --delay: calc(var(--wave) * var(--dur-glide)); }
.closing .tick {
  --delay: calc((1 - var(--wave)) * var(--dur-glide));
}
.tick > span {
  opacity: 0;
  transition: opacity var(--dur-glide) var(--ease-out-soft) var(--delay, 0s);
}
.tracking .tick > span { opacity: 1; }

.tick {
  position: absolute;
  right: 0;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  transform: translateY(-50%);
  color: hsl(var(--text-muted));
}
.tick::after {
  content: '';
  width: calc(var(--curve) * var(--peek));
  transform-origin: right;
  scale: var(--spread, 1) 1;
  transition: scale var(--dur-spring) var(--ease-spring);
  height: 1px;
  background: currentColor;
  box-shadow: 0 1px 1px hsl(var(--surface-sunken) / 75%);
}
.tracking .tick::after, .closing .tick::after {
  transition: width var(--dur-glide) var(--ease-out-soft) var(--delay, 0s);
}
.tracking .tick::after { width: var(--space-2); }
.tracking .major::after { width: var(--space-4); }
.monthly { color: hsl(var(--neutral-light)); font-size: var(--type-meta); }
.tracking .monthly::after { width: var(--space-5); }
.annual::after { height: 2px; }
.tracking .annual::after { width: var(--space-6); }
.hairline {
  position: absolute;
  top: var(--position);
  right: 0;
  width: var(--line-length);
  height: 2px;
  transform: translateY(-50%);
  background: hsl(var(--primary-light));
  box-shadow: 0 1px 2px hsl(var(--surface-sunken) / 75%);
  transition: width var(--settle) var(--ease-spring);
}
.tracking .hairline { transition: background-color var(--dur-snap) var(--ease-out-soft); }
.tracking .hairline::after {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: inherit;
  translate: -50% -50%;
}
.closing .hairline { transition: width var(--dur-glide) var(--ease-out-soft) var(--dur-glide); }
.hairline strong {
  position: absolute;
  display: flex;
  align-items: center;
  gap: var(--space-1);
  top: 50%;
  right: 100%;
  transform: translateY(-50%);
  white-space: nowrap;
  background: var(--primary-gradient);
  color: hsl(var(--surface-sunken));
  text-shadow: none;
  padding: var(--space-2) var(--space-3);
  border-radius: 999px;
  box-shadow: var(--popout-shadow);
  font-size: var(--type-body);
  opacity: var(--caption);
  transform-origin: right center;
  transition: opacity var(--dur-snap) var(--ease-out-soft), scale var(--dur-spring) var(--ease-spring),
    translate var(--dur-glide) var(--ease-out-soft);
}
.hairline .release-pill, .cancelling .date-pill {
  opacity: 0;
  scale: .86;
  translate: 0 -10px;
  transition-duration: var(--dur-snap);
}
.cancelling .date-pill { translate: 0 10px; }
.cancelling .release-pill {
  opacity: var(--caption);
  scale: 1;
  translate: 0 0;
  transition-duration: var(--dur-snap), var(--dur-spring), var(--dur-glide);
}
.tug {
  transition: width var(--dur-glide) var(--ease-out-soft), opacity var(--dur-snap) var(--ease-out-soft);
}
.tug.tucked { opacity: 0; width: 0; }
.hairline small {
  position: absolute;
  bottom: calc(100% + var(--space-1));
  left: 0;
  white-space: nowrap;
  font-weight: 700;
  opacity: 0;
  scale: .78;
  translate: 6px 6px;
  transform-origin: bottom left;
  transition: opacity var(--dur-snap) var(--ease-out-soft), scale var(--dur-snap) var(--ease-out-soft),
    translate var(--dur-snap) var(--ease-out-soft);
  padding: var(--space-1) var(--space-2);
  background: hsl(var(--surface-sunken));
  color: hsl(var(--neutral-light));
  border-radius: 999px;
}
.hairline small.offered {
  opacity: 1;
  scale: 1;
  translate: 0 0;
  transition-duration: var(--dur-snap), var(--dur-spring), var(--dur-glide);
  transition-timing-function: var(--ease-out-soft), var(--ease-spring), var(--ease-out-soft);
}
.lifted .hairline strong {
  transform-origin: center;
  right: clamp(8px, 100% - 4rem, 100vw - 9.5rem);
  transform: none;
  top: auto;
  bottom: calc(50% + var(--size-l));
}
.lifted .hairline .release-pill { right: clamp(8px, 100% - 6rem, 100vw - 12rem); }
.below .hairline strong {
  transform: none;
  bottom: auto;
  top: calc(50% + var(--size-l) + var(--space-5));
}
.cancelling .hairline { background: hsl(var(--neutral-light)); }
.hairline .release-pill {
  background: hsl(var(--surface-sunken));
  color: hsl(var(--neutral-light));
  outline: 1px solid currentColor;
}
.tracking .ticks { transition: opacity var(--dur-glide) var(--ease-out-soft); }
.cancelling .ticks { opacity: .35; }
@media (prefers-reduced-motion: no-preference) {
  html:not(.reduce-motion) .tracking .tug,
  html:not(.reduce-motion) .rail:has(.handle:hover) .tug {
    animation: tug 850ms var(--ease-out-soft) 2;
  }
}
@keyframes tug {
  0%, 100% { translate: 0; }
  45% { translate: -4px 0; }
}
small {
  color: hsl(var(--text-muted));
  text-transform: uppercase;
  font-size: var(--type-label);
}
@media (max-width: 1024px) and (hover: none) {
  .standalone .stop { right: 0; }
  .standalone .stop::before { right: var(--space-2); }
  .markers.resting .standalone:not(.open) .stop:not(:focus-visible) {
    width: var(--margin);
  }
  .mark-enter-active, .mark-leave-active {
    transition: opacity var(--dur-glide) var(--ease-out-soft);
  }
  .mark-leave-active { pointer-events: none; }
  .mark-enter-from, .mark-leave-to { opacity: 0; }
  .ticks {
    transition: opacity var(--dur-glide) var(--ease-out-soft);
  }
  .stop::before {
    transition: opacity var(--dur-glide) var(--ease-out-soft), transform var(--dur-spring) var(--ease-spring);
  }
  @media (prefers-reduced-motion: no-preference) {
    html:not(.reduce-motion) .ticks, html:not(.reduce-motion) .stop::before {
      transition: opacity var(--dur-glide) var(--ease-out-soft), translate var(--dur-glide) var(--ease-out-soft);
    }
    html:not(.reduce-motion) .markers.resting .rail:not(.active, .closing, .loading, :focus-visible) .ticks,
    html:not(.reduce-motion) .markers.resting .stops:not(.standalone, .open) .stop:not(:focus-visible)::before {
      translate: var(--space-2) 0;
    }
  }
  /* Sleeping controls leave the adjacent tile tappable. Touching the
     gutter or scrolling wakes their full 44px targets. */
  .markers.resting .rail:not(.active, .closing, .loading, :focus-visible) .handle,
  .markers.resting .stops:not(.standalone, .open) .stop:not(:focus-visible) { width: var(--margin); }
  .markers.resting .rail:not(.active, .closing, .loading, :focus-visible) {
    --line-length: var(--space-2);
  }
  .markers.resting .rail:not(.active, .closing, .loading, :focus-visible) .ticks,
  .markers.resting .stops:not(.standalone, .open) .stop:not(:focus-visible)::before { opacity: 0; }
}
</style>
