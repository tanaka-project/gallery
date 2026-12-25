<script setup lang="ts">
import { computed, shallowRef } from 'vue'

const props = defineProps<{ columns: boolean; current: number; ascending: boolean; busy: boolean }>()
const emit = defineEmits<{ jump: [date: string] }>()
const today = Date.now()
const start = Date.UTC(2005, 0, 1)
const span = today - start
const clamp = (n: number) => Math.min(today, Math.max(start, n))
const drag = shallowRef<{ id: number; x: number; y: number; date: number; pull: number; height: number }>()
const selected = computed(() => drag.value?.date ?? (Number.isFinite(props.current) ? props.current : today))
const ratio = computed(() => (selected.value - start) / span)
const position = computed(() => (props.ascending ? ratio.value : 1 - ratio.value) * 100 + '%')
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

// The pointer sensitivity and the tick positions share one time scale.
// Generate only visible calendar boundaries, keeping each tick keyed by date
// as finer divisions fade into the gaps between the existing ones.
const ticks = computed(() => {
  const d = drag.value
  if (!d) return []
  const extent = extentAt(d.pull)
  const px = d.height / extent
  const lower = Math.max(start, d.date - ratio.value * extent)
  const upper = Math.min(today, lower + extent)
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
    const fraction = (t - lower) / extent
    const text = annual ? year : monthly ? monthName.format(date) : day
    const alpha = annual ? 1 : fade(spacing, 3)
    // Keep sparse reference labels until adjacent dates have room.
    const density = annual ? (year % 5 ? fade(spacing, 17) : 1)
      : Math.max(fade(spacing, 18), major ? fade(spacing, monthly ? 7 : 5) : 0)
    const label = density * fade(Math.abs(t - d.date) * px, 6)
    if (t >= lower) result.push({ t, text, alpha, label, annual, monthly, major,
      top: (props.ascending ? fraction : 1 - fraction) * 100 + '%' })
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
function grab(e: PointerEvent) {
  if (props.busy || drag.value || e.button !== 0) return
  const rail = e.currentTarget as HTMLElement
  rail.setPointerCapture(e.pointerId)
  drag.value = { id: e.pointerId, x: e.clientX, y: e.clientY, date: selected.value, pull: 0, height: rail.clientHeight }
}
function move(e: PointerEvent) {
  const d = drag.value
  if (!d || d.id !== e.pointerId) return
  const pull = d.x - e.clientX
  const extent = extentAt(pull)
  const delta = (e.clientY - d.y) / d.height * extent * (props.ascending ? 1 : -1)
  drag.value = { ...d, pull, y: e.clientY, date: clamp(d.date + delta) }
}
function release(e: PointerEvent) {
  if (drag.value?.id !== e.pointerId) return
  if (iso(selected.value) !== iso(Number.isFinite(props.current) ? props.current : today)) emit('jump', iso(selected.value))
  drag.value = undefined
}
function key(e: KeyboardEvent) {
  if (e.key === 'Escape') drag.value = undefined
  if (!['ArrowUp', 'ArrowDown'].includes(e.key) || props.busy) return
  e.preventDefault()
  const direction = (e.key === 'ArrowDown') === props.ascending ? 1 : -1
  emit('jump', iso(clamp(selected.value + direction * (e.shiftKey ? 1 : 30) * 86400000)))
}
</script>

<template>
  <div class="rail" :class="{ active: drag }" :style="{ '--position': position }"
    role="slider" tabindex="0" aria-orientation="vertical" aria-label="Archive date"
    :aria-valuemin="start" :aria-valuemax="today" :aria-valuenow="selected" :aria-valuetext="title"
    @pointerdown.stop="grab" @pointermove.stop="move" @pointerup.stop="release"
    @lostpointercapture="drag = undefined" @pointercancel="drag = undefined" @keydown.stop="key">
    <i class="handle" />
    <div v-if="drag && !columns" class="ruler" aria-hidden="true">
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
  </div>
</template>

<style scoped>
.rail {
  position: fixed;
  inset: 25dvh 0 auto auto;
  height: 50dvh;
  width: var(--size-l);
  pointer-events: none;
  user-select: none;
  touch-action: none;
  color: hsl(var(--neutral-light));
}
.handle {
  z-index: 1;
  position: absolute;
  right: 0;
  top: var(--position);
  transform: translateY(-50%);
  width: 100%;
  height: calc(var(--size-l) * 1.5);
  display: grid;
  align-items: center;
  justify-items: end;
  pointer-events: auto;
  cursor: grab;
  touch-action: none;
}
.handle::after {
  content: '';
  width: var(--space-2);
  height: var(--size-l);
  background: var(--primary-gradient);
  border-radius: var(--radius-s) 0 0 var(--radius-s);
  box-shadow: var(--glass-edge), var(--shadow-float);
}
.active .handle::after, .rail:focus-visible .handle::after, .rail:has(.handle:hover) .handle::after { width: var(--space-5); }
.ruler {
  position: absolute;
  inset: 0 0 0 auto;
  width: calc(var(--space-7) * 2);
  font-size: var(--type-label);
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px var(--space-1) hsl(var(--surface-sunken));
}
.ruler::before {
  content: '';
  position: absolute;
  inset: calc(-1 * var(--space-6)) 0;
  background: linear-gradient(to left, hsl(var(--surface-sunken) / 96%) 55%, transparent);
  mask-image: linear-gradient(transparent, black var(--space-6), black calc(100% - var(--space-6)), transparent);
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
  top: 50%;
  left: 100%;
  width: calc(var(--space-7) * 2);
  height: 2px;
  background: hsl(var(--primary-light));
}
.ruler .tick { padding-right: var(--space-2); }
.active:has(.ruler) .handle::after { width: var(--space-2); }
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
@media (max-width: 1024px) {
  .rail:not(.active) .handle::after { width: var(--space-1); }
}
</style>
