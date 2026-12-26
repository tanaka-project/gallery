<script setup lang="ts">
import { computed, shallowRef } from 'vue'

const props = defineProps<{
  origin?: number
  columns: boolean
  current: number
  ascending: boolean
  busy: boolean
  jump: (date: string) => Promise<void>
}>()
const emit = defineEmits<{ returnToOrigin: [] }>()
const today = Date.now()
const start = Date.UTC(2005, 0, 1)
const span = today - start
const clamp = (n: number) => Math.min(today, Math.max(start, n))
interface Drag {
  id: number
  x: number
  y: number
  directionX: number
  directionY: number
  date: number
  pull: number
  height: number
  viewport: number
}
const drag = shallowRef<Drag>()
// A released pointer no longer owns the ruler, but the pending jump owns
// the handle until the gallery has either restored its anchor or failed.
const pending = shallowRef<{ date: number; position: string }>()
const loading = computed(() => props.busy || !!pending.value)
const selected = computed(() => drag.value?.date ?? pending.value?.date ?? (Number.isFinite(props.current) ? props.current : today))
function overview(time: number) {
  const ratio = (clamp(time) - start) / span
  return 25 + (props.ascending ? ratio : 1 - ratio) * 50
}
const position = computed(() => pending.value?.position ?? (drag.value && !props.columns
  ? drag.value.y + 'px'
  : overview(selected.value) + 'dvh'))
const iso = (value: number) => new Date(value).toISOString().slice(0, 10)
const title = computed(() => new Date(selected.value).toLocaleDateString('en-GB', {
  timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric'
}))
// Each calendar strip opens under the finger. Horizontal movement changes
// the scale only. All three strips read the same UTC date as the board query.
const reveal = (pull: number, from: number) => Math.min(1, Math.max(0, (pull - from) / 64))
const depth = (pull: number) => reveal(pull, 16) + reveal(pull, 96)
const monthName = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })
const dayMs = 86400000
function extentAt(pull: number) {
  if (!props.columns) {
    // Equal horizontal distances multiply the scale by the same factor.
    const progress = Math.max(0, Math.min(1, (pull - 8) / 184))
    return span * (10 * dayMs / span) ** progress
  }
  const zoom = depth(pull)
  const year = 365.25 * dayMs
  return zoom <= 1 ? span * (year / span) ** zoom : year / 12 ** (zoom - 1)
}

const returnMark = computed(() => {
  const time = props.origin
  if (time === undefined || !Number.isFinite(time)) return
  const d = drag.value
  const label = 'Return to ' + new Date(time).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric'
  })
  if (d && !props.columns) {
    const y = d.y + (time - d.date) * d.height / extentAt(d.pull) * (props.ascending ? 1 : -1)
    if (y < 0 || y > d.viewport) return
    return { top: y + 'px', label }
  }
  const top = overview(time)
  const gap = Math.abs(top - overview(selected.value))
  return { top: top + 'dvh', label, gap: gap + 'dvh' }
})

// The pointer sensitivity and the tick positions share one time scale.
// Generate only visible calendar boundaries, keeping each tick keyed by date
// as finer divisions fade into the gaps between the existing ones.
const ticks = computed(() => {
  const d = drag.value
  if (!d) return []
  const extent = extentAt(d.pull)
  const px = d.height / extent
  // Keep the selected instant at the physical pointer, even beyond the
  // resting rail. Clip the dates, never the pointer, at the archive ends.
  const above = d.y
  const below = d.viewport - above
  const lower = Math.max(start, d.date - (props.ascending ? above : below) / px)
  const upper = Math.min(today, d.date + (props.ascending ? below : above) / px)
  const first = new Date(lower)
  const result = []
  const fade = (space: number, threshold: number) => Math.min(1, Math.max(0, (space - threshold) / threshold))
  const days = dayMs * px > 3
  const months = 28 * dayMs * px > 3
  let t = Date.UTC(first.getUTCFullYear(), months ? first.getUTCMonth() : 0, days ? first.getUTCDate() : 1)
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
    const alpha = annual ? 1 : fade(spacing, 3)
    // Keep sparse reference labels until adjacent dates have room.
    const density = annual ? (year % 5 ? fade(spacing, 17) : 1)
      : Math.max(fade(spacing, 18), major ? fade(spacing, monthly ? 7 : 5) : 0)
    const label = density * fade(Math.abs(t - d.date) * px, 6)
    if (t >= lower) result.push({ t, text, alpha, label, annual, monthly, major,
      top: y + 'px' })
    t = days ? t + dayMs : Date.UTC(year, month + (months ? 1 : 12), 1)
  }
  return result
})
const strips = computed(() => {
  const d = new Date(selected.value)
  const year = d.getUTCFullYear()
  const month = d.getUTCMonth()
  const day = d.getUTCDate()
  const zoom = depth(drag.value?.pull ?? 0)
  return ['Year', 'Month', 'Day'].map((name, index) => {
    const rows = []
    for (let row = -4; row <= 4; row++) {
      const n = props.ascending ? row : -row
      // Step from the first to avoid skipping February when dragging on the 31st.
      const value = new Date(index === 0 ? Date.UTC(year + n, 0, 1)
        : index === 1 ? Date.UTC(year, month + n, 1) : Date.UTC(year, month, day + n))
      const text = index === 0 ? value.getUTCFullYear() : index === 1 ? monthName.format(value) : value.getUTCDate()
      rows.push({ row, text: +value < start || +value > today ? '' : text })
    }
    return { name, rows, visible: Math.min(1, Math.max(0, zoom + 1 - index)), active: Math.round(zoom) === index }
  })
})
// The departing ruler retains its last rendered pointer height after drag
// clears. Re-sample its current ticks, including any revealed by zooming.
function staggerTicks(el: Element, leaving = false) {
  if (!(el instanceof HTMLElement) || !el.classList.contains('ruler')) return
  const y = parseFloat(el.style.getPropertyValue('--position'))
  const reach = Math.max(y, window.innerHeight - y, 1)
  for (const tick of el.querySelectorAll<HTMLElement>('.tick')) {
    const distance = Math.min(1, Math.abs(parseFloat(tick.style.top) - y) / reach)
    tick.style.setProperty('--wave', String(leaving ? 1 - distance : distance))
  }
}

function grab(e: PointerEvent) {
  if (loading.value || drag.value || e.button !== 0) return
  const rail = e.currentTarget as HTMLElement
  rail.setPointerCapture(e.pointerId)
  drag.value = {
    id: e.pointerId, x: e.clientX, y: e.clientY, directionX: 0, directionY: 0,
    date: selected.value, pull: 0, height: rail.clientHeight, viewport: window.innerHeight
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
  const pull = Math.min(props.columns ? 160 : 192, Math.max(0, d.pull + dx * zoomWeight))
  const extent = extentAt((pull + d.pull) / 2)
  // At overview speed the pointer travels across the archive. Zooming in
  // adds a small counter-scroll so ticks travel underneath the pointer.
  const gain = props.columns ? 1 : 1 + 0.35 * (1 - extent / span)
  const delta = dy * timeWeight * gain * extent / d.height * (props.ascending ? 1 : -1)
  drag.value = { ...d, pull, x: e.clientX, y: e.clientY, directionX, directionY, date: clamp(d.date + delta) }
}
async function release(e: PointerEvent) {
  if (drag.value?.id !== e.pointerId) return
  const target = iso(selected.value)
  if (target !== iso(Number.isFinite(props.current) ? props.current : today)) {
    pending.value = { date: selected.value, position: position.value }
  }
  drag.value = undefined
  if (!pending.value) return
  try {
    await props.jump(target)
  } finally {
    pending.value = undefined
  }
}
function key(e: KeyboardEvent) {
  if (e.key === 'Escape') drag.value = undefined
  if (!['ArrowUp', 'ArrowDown'].includes(e.key) || loading.value) return
  e.preventDefault()
  const direction = (e.key === 'ArrowDown') === props.ascending ? 1 : -1
  void props.jump(iso(clamp(selected.value + direction * (e.shiftKey ? 1 : 30) * 86400000)))
}
</script>

<template>
  <div class="rail" :class="{ active: drag, loading, tracking: drag && !columns }" :style="{ '--position': position }"
    role="slider" tabindex="0" :aria-busy="loading" :aria-disabled="loading" aria-orientation="vertical" aria-label="Archive date"
    :aria-valuemin="start" :aria-valuemax="today" :aria-valuenow="selected" :aria-valuetext="title"
    @pointerdown.stop="grab" @pointermove.stop="move" @pointerup.stop="release"
    @lostpointercapture="drag = undefined" @pointercancel="drag = undefined" @keydown.stop="key">
    <i class="handle">
      <span class="preview-date" aria-hidden="true">{{ title }}</span>
      <Loader v-if="loading" size="var(--space-5)" color="hsl(var(--surface-sunken))" />
    </i>
    <Transition name="spine" @before-enter="staggerTicks" @before-leave="staggerTicks($event, true)">
      <div v-if="drag && !columns" class="ruler" :style="{ '--position': position }" aria-hidden="true">
        <div v-for="tick in ticks" :key="tick.t" class="tick"
          :class="{ annual: tick.annual, monthly: tick.monthly, major: tick.major }"
          :style="{ top: tick.top, opacity: tick.alpha }">
          <span :style="{ opacity: tick.label }">{{ tick.text }}</span>
        </div>
        <strong class="cursor-date">{{ title }}</strong>
      </div>
      <div v-else-if="drag" class="calendar" aria-hidden="true">
        <strong>{{ title }}</strong>
        <div class="scales">
          <div v-for="strip in strips" :key="strip.name" class="strip"
            :class="{ precise: strip.active }" :style="{ '--reveal': strip.visible }">
            <div class="wheel">
              <small>{{ strip.name }}</small>
              <span v-for="tick in strip.rows" :key="tick.row" :class="{ chosen: !tick.row }">{{ tick.text }}</span>
            </div>
          </div>
        </div>
        <small>{{ drag.pull < 160 ? '← Finer' : 'Coarser →' }}</small>
      </div>
    </Transition>
  </div>
  <button v-if="returnMark && !loading" type="button" class="return-mark"
    :style="{ top: returnMark.top, '--gap': returnMark.gap }"
    :aria-label="returnMark.label" :title="returnMark.label" :disabled="!!drag"
    @click="emit('returnToOrigin')">
    <span aria-hidden="true" />
  </button>
</template>

<style scoped>
.rail {
  --settle: calc(var(--dur-spring) + var(--dur-snap));
  position: fixed;
  inset: 25dvh 0 auto auto;
  height: 50dvh;
  width: var(--size-l);
  pointer-events: none;
  user-select: none;
  touch-action: none;
  color: hsl(var(--neutral-light));
}
/* Only the released handle settles. The captured pointer owns both
   vertical positions, including while the ruler springs in from the edge. */
.rail:not(.active) .handle { transition: top var(--settle) var(--ease-spring); }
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
  filter: drop-shadow(0 1px 1px hsl(var(--surface-sunken) / 75%));
}
/* Clip the marks to the edge curve. Keep the centre tick aligned with
   the pointer as the marks extend. */
.handle::after {
  content: '';
  width: var(--space-4);
  height: calc(var(--space-6) * 2);
  mask: url('./archive-notch.svg') center / 100% 100% no-repeat;
  background:
    var(--primary-gradient) center / 100% 3px no-repeat,
    linear-gradient(transparent calc(50% - 1px), hsl(var(--neutral-light) / 82%) calc(50% - 1px) calc(50% + 1px), transparent calc(50% + 1px))
      center / 100% var(--space-2) repeat-y;
  transition: width var(--settle) var(--ease-spring), height var(--settle) var(--ease-spring),
    opacity var(--dur-snap) var(--ease-out-soft);
}
.preview-date {
  position: absolute;
  right: var(--space-7);
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-s);
  white-space: nowrap;
  font: inherit;
  font-style: normal;
  font-variant-numeric: tabular-nums;
  background: hsl(var(--surface-sunken) / 94%);
  color: var(--ink-tint);
  box-shadow: var(--popout-shadow);
  pointer-events: none;
  opacity: 0;
  translate: var(--space-3) 0;
  transition: opacity var(--dur-snap) var(--ease-out-soft), translate var(--settle) var(--ease-spring);
}
/* Leave the return arrow clickable when it sits beside the handle. */
.rail:has(+ .return-mark) .preview-date { right: calc(2 * var(--size-l)); }
@media (max-width: 1024px) {
  .handle::after { width: var(--space-3); }
}
@media (hover: hover) {
  .rail:not(.active, .loading) .handle:hover::after { width: var(--size-m); }
  .rail:not(.active, .loading) .handle:hover .preview-date { opacity: 1; translate: 0; }
}
.rail:focus-visible:not(.active, .loading) .handle::after { width: var(--size-m); }
.rail:focus-visible:not(.active, .loading) .preview-date { opacity: 1; translate: 0; }
.tracking .handle::after { opacity: 0; }
.active .handle { cursor: grabbing; }
.loading .handle { cursor: progress; }
.rail.loading .handle::after {
  background: var(--primary-gradient);
  width: var(--size-m);
  height: calc(var(--size-l) * 2);
}
.handle .loader {
  position: absolute;
  right: calc((var(--size-m) - var(--space-5)) / 2);
  z-index: 1;
  pointer-events: none;
}

/* Keep the return target outside the slider and its pointer capture.
   Shift sideways only when the two touch areas would overlap. */
.return-mark {
  position: fixed;
  z-index: 2;
  right: 0;
  transform: translateY(-50%);
  display: grid;
  place-items: center;
  width: var(--size-l);
  height: var(--size-l);
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  pointer-events: auto;
  color: hsl(var(--surface-sunken));
}
.return-mark:not(:disabled) {
  --shift: clamp(0px, (var(--size-l) * 1.4 - var(--gap, 0px)) * 8, var(--size-l));
  right: var(--shift);
  transition: right var(--dur-spring) var(--ease-spring);
}
.return-mark::before {
  content: '';
  position: absolute;
  right: calc(-1 * var(--shift, 0px));
  width: calc(var(--size-m) + var(--shift, 0px));
  height: 1px;
  background: hsl(var(--neutral-light));
  box-shadow: var(--shadow-float);
  pointer-events: none;
}
.return-mark span {
  position: relative;
  display: grid;
  place-items: center;
  width: var(--size-m);
  height: var(--size-m);
  border-radius: 50%;
  background: hsl(var(--neutral-light));
  box-shadow: var(--popout-shadow);
  transition: scale var(--dur-spring) var(--ease-spring);
}
.return-mark span::after {
  content: '';
  width: var(--space-4);
  height: var(--space-4);
  background: currentColor;
  mask: url('@/assets/gallery/back.svg') center / contain no-repeat;
}
.return-mark:is(:hover, :focus-visible) span { scale: 1.12; }
.return-mark:disabled {
  right: calc(var(--space-7) * 2);
  pointer-events: none;
  opacity: 1;
}
.return-mark:disabled::before { width: calc(var(--space-7) * 2); right: calc(-2 * var(--space-7)); }

.spine-enter-active {
  transition: opacity calc(var(--dur-spring) + var(--dur-glide)) var(--ease-out-soft);
}
.spine-leave-active {
  /* Let the outer ticks retract before fading the hairline and backdrop. */
  transition: opacity var(--dur-spring) ease-in-out var(--dur-glide);
}
.spine-enter-from, .spine-leave-to { opacity: 0; }
.calendar.spine-enter-active, .spine-enter-active .cursor-date {
  transition: translate var(--settle) var(--ease-spring), opacity var(--dur-glide) var(--ease-out-soft);
}
.calendar.spine-leave-active, .spine-leave-active .cursor-date {
  transition: translate var(--dur-spring) ease-in-out var(--dur-glide),
    opacity var(--dur-spring) ease-in-out var(--dur-glide);
}
.calendar.spine-enter-from, .calendar.spine-leave-to,
.spine-enter-from .cursor-date, .spine-leave-to .cursor-date {
  translate: var(--space-5) 0;
}
.ruler {
  position: fixed;
  inset: 0 0 0 auto;
  width: calc(var(--space-7) * 2);
  font-size: var(--type-label);
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px var(--space-1) hsl(var(--surface-sunken));
}
.ruler::before {
  content: '';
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
.spine-enter-active .tick, .spine-leave-active .tick {
  transition: translate var(--dur-spring) var(--ease-spring)
    calc(var(--wave, 0) * var(--dur-glide));
}
.spine-leave-active .tick { transition-timing-function: ease-in-out; }
.spine-enter-from .tick, .spine-leave-to .tick {
  translate: calc(100% + var(--space-3)) 0;
}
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
  width: var(--space-2);
  height: 1px;
  background: currentColor;
}
.major::after { width: var(--space-4); }
.monthly { color: hsl(var(--neutral-light)); font-size: var(--type-meta); }
.monthly::after { width: var(--space-5); }
.annual::after { width: var(--space-6); height: 2px; }
.cursor-date {
  position: absolute;
  top: var(--position);
  right: 100%;
  transform: translateY(-50%);
  white-space: nowrap;
  background: var(--primary-gradient);
  color: hsl(var(--surface-sunken));
  text-shadow: none;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-s);
  box-shadow: var(--popout-shadow);
  font-size: var(--type-body);
}
.cursor-date::after {
  content: '';
  position: absolute;
  top: calc(50% - 1px);
  left: 100%;
  width: calc(var(--space-7) * 2);
  height: 2px;
  background: hsl(var(--primary-light));
}
.ruler .tick { padding-right: var(--space-2); }
.calendar {
  position: absolute;
  top: 50%;
  right: var(--size-l);
  transform: translateY(-50%);
  display: grid;
  justify-items: center;
  gap: var(--space-2);
  width: max-content;
  padding: var(--space-3);
  border-radius: var(--radius-m);
  background: hsl(var(--surface-sunken) / 96%);
  box-shadow: var(--popout-shadow);
  font-variant-numeric: tabular-nums;
  --strip: min(22vw, calc(var(--size-l) + var(--space-5)));
}
.calendar strong { color: var(--ink-tint); font-size: var(--type-body); }
.scales { display: flex; flex-direction: row-reverse; }
.strip {
  width: calc(var(--strip) * var(--reveal));
  opacity: var(--reveal);
  overflow: hidden;
}
.wheel {
  width: var(--strip);
  text-align: center;
  display: grid;
  grid-template-rows: repeat(10, min(6dvh, var(--space-6)));
  align-items: center;
  mask-image: linear-gradient(black 9%, #0005 14%, black 43% 66%, #0004);
}
small {
  color: hsl(var(--text-muted));
  text-transform: uppercase;
  font-size: var(--type-label);
}
.precise small { color: var(--ink-tint); }
.wheel span {
  display: grid;
  place-items: center;
  height: 100%;
  color: hsl(var(--text-muted));
}
.wheel .chosen {
  background: var(--fill-tint);
  color: var(--ink-tint);
  font-size: var(--type-body);
}
.precise .chosen {
  background: var(--primary-gradient);
  color: hsl(var(--surface-sunken));
  border-radius: var(--radius-xs);
}
@media (max-height: 420px) {
  .calendar { gap: var(--space-1); padding-block: var(--space-1); }
  .wheel { grid-template-rows: repeat(6, var(--space-5)); }
  .wheel span:nth-child(-n+3), .wheel span:nth-last-child(-n+2) { display: none; }
}
</style>
