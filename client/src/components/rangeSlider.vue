<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'

// The slider (docs/design-system.md, Slider). A pill track with a sunset fill
// from the start to the value and no visible thumb; at the minimum the fill
// is a ball. Dragging follows the pointer with a gentle pull toward the
// nearest step and a spring settles it there on release; keys step with the
// same spring. `live` reports the value in between while it moves, and
// undefined once it rests, for a preview that follows the motion.
const props = withDefaults(defineProps<{
  min?: number
  max: number
  step?: number
  continuous?: boolean
  dots?: boolean
  dragPreviewOnly?: boolean
  disabled?: boolean
  label?: string
  labelledby?: string
  valueText?: string
}>(), { min: 0, step: 1 })
const model = defineModel<number>({ required: true })
const emit = defineEmits<{ live: [value: number | undefined] }>()

const track = ref<HTMLElement>()
const shown = ref(model.value)
const dragging = ref(false)
let frame = 0
let velocity = 0
let lastTime = 0

const span = computed(() => Math.max(props.max - props.min, Number.EPSILON))
const fraction = computed(() => Math.min(1, Math.max(0, (shown.value - props.min) / span.value)))
const stepCount = computed(() => Math.round(span.value / props.step))
const showDots = computed(() => props.dots && stepCount.value > 0 && stepCount.value <= 40)

watch(model, (value) => {
  if (!dragging.value && !frame) shown.value = value
})

function clamp(value: number) {
  return Math.min(props.max, Math.max(props.min, value))
}
function nearest(value: number) {
  return clamp(props.min + Math.round((value - props.min) / props.step) * props.step)
}
function stillMotion() {
  const root = document.documentElement.classList
  return root.contains('reduce-motion') || root.contains('no-motion')
}

function stop() {
  cancelAnimationFrame(frame)
  frame = 0
}

// A spring from where the fill is to the target, carrying the speed it had.
function settle(target: number) {
  stop()
  if (props.dragPreviewOnly) emit('live', undefined)
  if (stillMotion()) {
    shown.value = props.dragPreviewOnly ? model.value : target
    if (!props.dragPreviewOnly) emit('live', undefined)
    return
  }
  lastTime = performance.now()
  const tick = (now: number) => {
    let dt = Math.min(0.05, (now - lastTime) / 1000)
    lastTime = now
    while (dt > 0) {
      const h = Math.min(dt, 1 / 240)
      const force = 300 * (target - shown.value) - 26 * velocity
      velocity += force * h
      shown.value += velocity * h
      dt -= h
    }
    if (Math.abs(target - shown.value) < span.value / 2000 && Math.abs(velocity) < span.value / 200) {
      shown.value = props.dragPreviewOnly ? model.value : target
      velocity = 0
      frame = 0
      if (!props.dragPreviewOnly) emit('live', undefined)
      return
    }
    if (!props.dragPreviewOnly) emit('live', shown.value)
    frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
}

function valueAt(clientX: number) {
  const rect = track.value!.getBoundingClientRect()
  const end = rect.height
  const f = (clientX - rect.left - end / 2) / Math.max(1, rect.width - end)
  const raw = clamp(props.min + f * span.value)
  if (props.continuous) return raw
  // A gentle pull toward the nearest step while the finger moves.
  return raw + (nearest(raw) - raw) * 0.3
}

function follow(event: PointerEvent) {
  const now = performance.now()
  const next = valueAt(event.clientX)
  const dt = Math.max(1, now - lastTime) / 1000
  velocity = (next - shown.value) / dt
  lastTime = now
  shown.value = next
  if (props.continuous) model.value = next
  emit('live', next)
}

function down(event: PointerEvent) {
  if (props.disabled || event.button !== 0) return
  stop()
  dragging.value = true
  velocity = 0
  lastTime = performance.now()
  try { track.value!.setPointerCapture(event.pointerId) } catch { /* a synthetic pointer */ }
  track.value!.focus({ preventScroll: true })
  follow(event)
  // Clicking across the track is a jump, not drag velocity.
  if (props.dragPreviewOnly) velocity = 0
}
function move(event: PointerEvent) {
  if (dragging.value) follow(event)
}
function up() {
  if (!dragging.value) return
  dragging.value = false
  if (props.continuous) {
    emit('live', undefined)
    return
  }
  // The last move's speed only counts if the finger was still moving.
  if (performance.now() - lastTime > 80) velocity = 0
  const target = nearest(shown.value)
  model.value = target
  settle(target)
}

function key(event: KeyboardEvent) {
  if (props.disabled) return
  const page = Math.max(props.step, nearest(span.value / 10))
  const target = {
    ArrowLeft: model.value - props.step, ArrowDown: model.value - props.step,
    ArrowRight: model.value + props.step, ArrowUp: model.value + props.step,
    PageDown: model.value - page, PageUp: model.value + page,
    Home: props.min, End: props.max
  }[event.key]
  if (target === undefined) return
  event.preventDefault()
  const value = nearest(target)
  if (value === model.value) return
  model.value = value
  settle(value)
}

onBeforeUnmount(() => {
  stop()
  if (dragging.value && props.dragPreviewOnly) emit('live', undefined)
})
</script>

<template>
  <div
    ref="track"
    class="range-slider"
    :class="{ 'is-dragging': dragging }"
    role="slider"
    :tabindex="disabled ? -1 : 0"
    :aria-label="label"
    :aria-labelledby="labelledby"
    :aria-valuemin="min"
    :aria-valuemax="max"
    :aria-valuenow="model"
    :aria-valuetext="valueText"
    :aria-disabled="disabled || undefined"
    :style="{ '--fraction': fraction }"
    @pointerdown="down"
    @pointermove="move"
    @pointerup="up"
    @pointercancel="up"
    @lostpointercapture="up"
    @keydown="key"
  >
    <span class="range-fill" aria-hidden="true" />
    <span v-if="showDots" class="range-dots" aria-hidden="true">
      <i
        v-for="index in stepCount + 1"
        :key="index"
        :class="{
          'is-under': (index - 1) / stepCount <= fraction + 0.0001,
          'is-value': Math.abs(min + (index - 1) * step - model) < step / 2
        }"
        :style="{ '--at': (index - 1) / stepCount }"
      />
    </span>
  </div>
</template>

<style scoped>
.range-slider {
  --end: var(--size-xs);
  position: relative;
  height: var(--end);
  border-radius: 999px;
  background: var(--fill-track);
  box-shadow: var(--sunk);
  /* Dragged, so it takes the grab cursors; a click on the track still jumps. */
  cursor: grab;
  touch-action: none;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}

/* The hit area reaches the 44px touch target. */
.range-slider::before {
  content: '';
  position: absolute;
  inset: calc((2.75rem - var(--end)) / -2) 0;
}

.range-slider:active:not([aria-disabled='true']) {
  cursor: grabbing;
}

.range-slider[aria-disabled='true'] {
  opacity: 0.45;
  cursor: default;
}

.range-fill {
  position: absolute;
  inset-block: 0;
  inset-inline-start: 0;
  width: calc(var(--end) + (100% - var(--end)) * var(--fraction));
  border-radius: inherit;
  background: linear-gradient(to bottom, var(--g-top), var(--g-bot));
  box-shadow: var(--lit);
}

.range-dots {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

/* A dot for every step on the centre line, where the fill's round end
   comes to rest: lighter under the fill, and the one at the value white. */
.range-dots i {
  position: absolute;
  top: 50%;
  left: calc(var(--end) / 2 + (100% - var(--end)) * var(--at));
  width: 0.25rem;
  height: 0.25rem;
  margin: -0.125rem 0 0 -0.125rem;
  border-radius: 50%;
  background: hsl(var(--neutral-light) / 30%);
  transition: background-color var(--dur-snap), scale var(--dur-snap) var(--ease-out-soft);
}

.range-dots i.is-under {
  background: hsl(0deg 0% 100% / 45%);
}

.range-dots i.is-value {
  background: #fff;
  scale: 1.6;
}
</style>
