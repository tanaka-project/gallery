<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'

// A zoom dial in the manner of a camera's zoom ring. An arc sits above the
// point the zoom goes to, a fixed mark at its top, and a logarithmic scale
// turns under the mark. Fit (the fully zoomed-out picture) and 1:1 (one image
// pixel per device pixel) are marked; when the native size is known the other
// steps are percentages of the original, otherwise multiples of the fit.
// The scale follows the zoom with a short glide, like the image's transform.
const props = defineProps<{
  /** The zoom relative to the fitted picture. */
  scale: number
  /** The scale at which the original shows 1:1, when the board reports a size. */
  native?: number
  /** The largest scale the zoom allows. */
  max: number
  /** Where the dial starts turning from when it appears. */
  from?: number
}>()

const radius = 74
const degreesPerOctave = 38
const visibleDegrees = 74
const pad = 34
const size = (radius + pad) * 2
const center = size / 2

// The shown value glides toward the zoom in log space.
const shown = ref(Math.log2(props.from ?? props.scale))
let frame = 0
let last = 0
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
function glide(time: number) {
  const target = Math.log2(props.scale)
  const step = last ? time - last : 16
  last = time
  shown.value += (target - shown.value) * (1 - Math.exp(-step / 70))
  if (Math.abs(target - shown.value) > 0.002) frame = requestAnimationFrame(glide)
  else {
    shown.value = target
    frame = 0
    last = 0
  }
}
watch(() => props.scale, (value) => {
  if (reducedMotion.matches) {
    shown.value = Math.log2(value)
    return
  }
  if (!frame) frame = requestAnimationFrame(glide)
})
if (!reducedMotion.matches && props.from !== undefined && props.from !== props.scale) frame = requestAnimationFrame(glide)
else shown.value = Math.log2(props.scale)
onBeforeUnmount(() => cancelAnimationFrame(frame))

function angleOf(scale: number) {
  return (Math.log2(scale) - shown.value) * degreesPerOctave
}
function polar(angle: number, distance: number) {
  const radians = angle * Math.PI / 180
  return { x: center + distance * Math.sin(radians), y: center - distance * Math.cos(radians) }
}
function fade(angle: number) {
  return Math.max(0, 1 - (Math.abs(angle) / visibleDegrees) ** 3)
}

const percent = (scale: number) => Math.round(scale / props.native! * 100)
const closeTo = (a: number, b: number) => Math.abs(Math.log2(a / b)) < 0.06

// Every tick on the scale, from fit to the maximum. Major ticks carry a label.
const marks = computed(() => {
  const list: { scale: number; major: boolean; label?: string; kind?: 'fit' | 'native' }[] = []
  const add = (scale: number, major: boolean, label?: string, kind?: 'fit' | 'native') => {
    if (scale < 1 - 1e-6 || scale > props.max + 1e-6) return
    if (list.some((mark) => closeTo(mark.scale, scale))) return
    list.push({ scale, major, label, kind })
  }
  const native = props.native
  add(1, true, 'Fit', 'fit')
  if (native && native > 1.01) {
    add(native, true, '1:1', 'native')
    for (let k = -24; k <= 24; k++) {
      const scale = native * 2 ** (k / 4)
      const major = k % 4 === 0
      add(scale, major, major ? `${percent(scale)}%` : undefined)
    }
  } else {
    for (let k = 1; k <= 24; k++) {
      const scale = 2 ** (k / 4)
      const major = k % 4 === 0
      add(scale, major, major ? `${Math.round(scale)}×` : undefined)
    }
  }
  return list
})

const ticks = computed(() => marks.value.flatMap((mark) => {
  const angle = angleOf(mark.scale)
  const opacity = fade(angle)
  if (!opacity) return []
  const inner = polar(angle, radius)
  const outer = polar(angle, radius + (mark.kind ? 12 : mark.major ? 9 : 5))
  const text = polar(angle, radius + 22)
  return [{ ...mark, angle, opacity, inner, outer, text }]
}))

// The track between fit and the maximum, cut to the visible part.
const track = computed(() => {
  const from = Math.max(-visibleDegrees, angleOf(1))
  const to = Math.min(visibleDegrees, angleOf(props.max))
  if (to <= from) return ''
  const start = polar(from, radius)
  const end = polar(to, radius)
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${end.x} ${end.y}`
})

const readout = computed(() => {
  const scale = 2 ** shown.value
  const native = props.native
  if (closeTo(scale, 1) && (!native || !closeTo(scale, native))) return { text: 'Fit', native: false }
  if (native && native > 1.01) {
    if (Math.abs(scale / native - 1) < 0.015) return { text: '1:1', native: true }
    return { text: `${percent(scale)} %`, native: false }
  }
  return { text: `${scale.toFixed(1)}×`, native: false }
})
// A dark band behind the scale, like the rubber ring of a lens, keeps the
// ticks readable on light pictures.
const bandRadius = radius + 13
const bandStart = polar(-visibleDegrees + 6, bandRadius)
const bandEnd = polar(visibleDegrees - 6, bandRadius)
const band = `M ${bandStart.x} ${bandStart.y} A ${bandRadius} ${bandRadius} 0 0 1 ${bandEnd.x} ${bandEnd.y}`
const mark = polar(0, radius - 6)
const markEnd = polar(0, radius + 8)
const readoutAt = polar(0, radius - 22)
</script>

<template>
  <svg class="zoom-dial" :width="size" :height="size" :viewBox="`0 0 ${size} ${size}`" aria-hidden="true">
    <defs>
      <filter id="zoom-dial-shadow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="0" stdDeviation="1" flood-color="#000" flood-opacity="0.85" />
      </filter>
    </defs>
    <path class="dial-band" :d="band" />
    <g filter="url(#zoom-dial-shadow)">
      <path v-if="track" class="dial-track" :d="track" />
      <g v-for="tick in ticks" :key="tick.scale" :opacity="tick.opacity" :class="tick.kind && `dial-${tick.kind}`">
        <line class="dial-tick" :class="{ 'is-major': tick.major }" :x1="tick.inner.x" :y1="tick.inner.y" :x2="tick.outer.x" :y2="tick.outer.y" />
        <text
          v-if="tick.label"
          class="dial-label"
          :x="tick.text.x"
          :y="tick.text.y"
          :transform="`rotate(${tick.angle} ${tick.text.x} ${tick.text.y})`"
        >{{ tick.label }}</text>
      </g>
      <line class="dial-mark" :x1="mark.x" :y1="mark.y" :x2="markEnd.x" :y2="markEnd.y" />
    </g>
    <foreignObject :x="readoutAt.x - 40" :y="readoutAt.y - 11" width="80" height="22">
      <div class="dial-readout" :class="{ 'is-native': readout.native }">{{ readout.text }}</div>
    </foreignObject>
  </svg>
</template>

<style scoped>
.zoom-dial {
  display: block;
  overflow: visible;
  pointer-events: none;
  font-family: inherit;
}
.dial-band {
  fill: none;
  stroke: hsl(var(--compl-background) / 42%);
  stroke-width: 34;
  stroke-linecap: round;
}
.dial-track {
  fill: none;
  stroke: hsl(var(--neutral-light) / 35%);
  stroke-width: 1.5;
}
.dial-tick {
  stroke: hsl(var(--neutral-light) / 80%);
  stroke-width: 1.25;
  stroke-linecap: round;
}
.dial-tick.is-major { stroke: hsl(var(--neutral-light)); stroke-width: 1.75; }
.dial-label {
  fill: hsl(var(--neutral-light));
  font-size: 10px;
  font-weight: 700;
  text-anchor: middle;
  dominant-baseline: central;
}
.dial-fit .dial-label { fill: hsl(var(--text-muted)); }
.dial-native .dial-tick { stroke: hsl(var(--lux)); stroke-width: 2.25; }
.dial-native .dial-label { fill: hsl(var(--lux)); }
.dial-mark {
  stroke: hsl(var(--primary-light));
  stroke-width: 2.5;
  stroke-linecap: round;
}
.dial-readout {
  display: grid;
  place-items: center;
  width: fit-content;
  height: 100%;
  margin-inline: auto;
  padding-inline: 0.55rem;
  border-radius: 999px;
  background: var(--fill-glass, hsl(var(--compl-background) / 72%));
  -webkit-backdrop-filter: blur(10px);
  backdrop-filter: blur(10px);
  color: hsl(var(--neutral-light));
  font-size: 0.72rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.dial-readout.is-native { color: hsl(var(--lux)); }
</style>
