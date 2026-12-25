<script setup lang="ts">
import { computed, shallowRef } from 'vue'

const props = defineProps<{ current: number; ascending: boolean; busy: boolean }>()
const emit = defineEmits<{ jump: [date: string] }>()
const today = Date.now()
const start = Date.UTC(2005, 0, 1)
const span = today - start
const clamp = (n: number) => Math.min(today, Math.max(start, n))
const drag = shallowRef<{ id: number; x: number; y: number; date: number; level: number; height: number }>()
const selected = computed(() => drag.value?.date ?? (Number.isFinite(props.current) ? props.current : today))
const ratio = computed(() => (selected.value - start) / span)
const position = computed(() => (props.ascending ? ratio.value : 1 - ratio.value) * 100 + '%')
const iso = (value: number) => new Date(value).toISOString().slice(0, 10)
const title = computed(() => new Date(selected.value).toLocaleDateString('en-GB', {
  timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric'
}))
function grab(e: PointerEvent) {
  if (props.busy || drag.value || e.button !== 0) return
  const rail = e.currentTarget as HTMLElement
  rail.setPointerCapture(e.pointerId)
  drag.value = { id: e.pointerId, x: e.clientX, y: e.clientY, date: selected.value, level: 0, height: rail.clientHeight }
}
function move(e: PointerEvent) {
  const d = drag.value
  if (!d || d.id !== e.pointerId) return
  const distance = d.x - e.clientX
  const level = distance > 144 ? 2 : distance > 60 ? 1 : 0
  // Change the sensitivity around the last point, without jumping in time.
  const extent = [span, 365 * 86400000, 31 * 86400000][level]
  const delta = (e.clientY - d.y) / d.height * extent * (props.ascending ? 1 : -1)
  drag.value = { ...d, level, y: e.clientY, date: clamp(d.date + delta) }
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
    <i class="track" />
    <i class="handle" />
    <div v-if="drag" class="date">
      <small>{{ ['Archive', '12 months', '31 days'][drag.level] }}</small>
      {{ title }}
      <small v-if="drag.level < 2">← Pull left to refine</small>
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
.track, .handle, .date { position: absolute; right: 0; }
.track {
  inset-block: 0;
  width: var(--space-3);
  background: repeating-linear-gradient(currentColor 0 1%, transparent 1% 5%);
  opacity: 0;
}
.handle {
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
.active .track, .rail:focus-visible .track, .rail:has(.handle:hover) .track { opacity: .8; }
.active .handle::after, .rail:focus-visible .handle::after, .rail:has(.handle:hover) .handle::after { width: var(--space-5); }
.date {
  top: var(--position);
  transform: translateY(-50%);
  right: var(--size-l);
  white-space: nowrap;
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-s);
  background: hsl(var(--surface-sunken));
  box-shadow: var(--popout-shadow);
  font-size: var(--type-heading);
  font-variant-numeric: tabular-nums;
}
small { display: block; color: var(--ink-tint); font-size: var(--type-label); text-transform: uppercase; }
@media (max-width: 1024px) {
  .rail:not(.active) .handle::after { width: var(--space-1); }
}
</style>
