<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'

// A zoom dial in the manner of a camera's zoom ring. Its readout sits on the
// point the zoom goes to, in place of the cursor (the page places it, above
// the fingers for a pinch), and a short arc curves under it like a smile, a
// fixed mark at its bottom, while a logarithmic scale
// turns under the mark. Fit (the fully zoomed-out picture) and 1:1 (one image
// pixel per device pixel) are marked; when the native size is known the other
// steps are multiples of the original (0.5×, 2×), otherwise of the fit.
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

const radius = 64
const degreesPerOctave = 50
const visibleDegrees = 52
// A label is left off when it would sit within this many octaves of a label
// already placed (1:1 first, then Fit), so texts never overlap.
const labelGap = 0.55
// Room below the arc for the outer labels, and above its bottom for the readout.
const pad = 33
const inside = 42
const size = (radius + pad) * 2
const center = size / 2
// Only the band from the readout above the arc's bottom to the labels under
// it is drawn; the rest of the circle never shows.
const top = center + radius - inside
const height = inside + pad
// Drawn a little larger than its viewBox, so strokes, type and glow grow
// together; the type is set large in viewBox units to stay readable. The
// shade behind it lives in the page, next to the image, so it can blend with
// the picture (see .zoom-dial-shade there).
const magnify = 1.15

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

// Appearing, the chevron rises in, the ticks draw out of the arc from the mark
// toward the ends, their labels follow, and the readout pops in last. The
// class lasts as long as that takes, so ticks that turn into view later just
// appear. Leaving runs it backwards: the ticks sink into the arc from the ends
// toward the mark, then the readout and chevron go. The page's transition on
// the anchor (dial-anchor-leave-active) starts it and waits for it.
const entering = ref(true)
let enterTimer: ReturnType<typeof setTimeout> | undefined
onMounted(() => { enterTimer = setTimeout(() => { entering.value = false }, 340) })
onBeforeUnmount(() => clearTimeout(enterTimer))
const startShown = Math.log2(props.from ?? props.scale)
const inStep = 1.2
const outStep = 3
function tickTiming(scale: number, angle: number) {
  const entry = Math.abs((Math.log2(scale) - startShown) * degreesPerOctave)
  return {
    '--in': `${Math.min(entry, visibleDegrees) * inStep}ms`,
    '--out': `${Math.max(0, visibleDegrees - Math.abs(angle)) * outStep}ms`
  }
}

function angleOf(scale: number) {
  return (Math.log2(scale) - shown.value) * degreesPerOctave
}
// Angles run from the bottom of the circle, larger zooms to the right.
function polar(angle: number, distance: number) {
  const radians = angle * Math.PI / 180
  return { x: center + distance * Math.sin(radians), y: center + distance * Math.cos(radians) }
}
function fade(angle: number) {
  return Math.max(0, 1 - (Math.abs(angle) / visibleDegrees) ** 3)
}

/** The zoom as a multiple of the original's native size. */
const ofOriginal = (scale: number) => scale / props.native!
/** A tick label: as short as it can be exact, 0.25×, 0.5×, 2×. */
const tickLabel = (value: number) => `${Number(value.toFixed(2))}×`
const closeTo = (a: number, b: number) => Math.abs(Math.log2(a / b)) < 0.06

// Every tick on the scale, from fit to the maximum. Major ticks carry a label.
const marks = computed(() => {
  const list: { scale: number; major: boolean; label?: string; kind?: 'fit' | 'native' }[] = []
  const add = (scale: number, major: boolean, label?: string, kind?: 'fit' | 'native') => {
    if (scale < 1 - 1e-6 || scale > props.max + 1e-6) return
    if (list.some((mark) => closeTo(mark.scale, scale))) return
    const crowded = list.some((mark) => mark.label && Math.abs(Math.log2(mark.scale / scale)) < labelGap)
    list.push({ scale, major, label: crowded ? undefined : label, kind })
  }
  const native = props.native
  if (native && native > 1.01) add(native, true, '1:1', 'native')
  add(1, true, 'Fit', 'fit')
  if (native && native > 1.01) {
    for (let k = -24; k <= 24; k++) {
      const scale = native * 2 ** (k / 4)
      const major = k % 4 === 0
      add(scale, major, major ? tickLabel(ofOriginal(scale)) : undefined)
    }
  } else {
    for (let k = 1; k <= 24; k++) {
      const scale = 2 ** (k / 4)
      const major = k % 4 === 0
      add(scale, major, major ? tickLabel(scale) : undefined)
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
  const text = polar(angle, radius + (mark.kind === 'native' ? 27 : 21))
  const gem = polar(angle, radius + 17)
  return [{ ...mark, angle, opacity, inner, outer, text, gem }]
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
    return { text: `${ofOriginal(scale).toFixed(1)}×`, native: false }
  }
  return { text: `${scale.toFixed(1)}×`, native: false }
})
// The mark at the bottom: a glowing chevron pointing up at the scale.
const tip = polar(0, radius - 3)
const chevron = `M ${tip.x - 5} ${tip.y + 13} L ${tip.x} ${tip.y + 4} L ${tip.x + 5} ${tip.y + 13}`
const markStart = polar(0, radius - 4)
const markEnd = polar(0, radius + 7)
const readoutAt = polar(0, radius - 24)
/** How far below the dial's top edge the readout's centre lies, in pixels. */
const hold = (readoutAt.y - top) * magnify
const id = useId().replace(/[^\w-]/g, '')
const glow = `zoom-dial-glow-${id}`
const sunset = `zoom-dial-sunset-${id}`
const diamond = (point: { x: number; y: number }) => `M ${point.x} ${point.y - 3.5} L ${point.x + 3.5} ${point.y} L ${point.x} ${point.y + 3.5} L ${point.x - 3.5} ${point.y} Z`
</script>

<template>
  <div class="zoom-dial" :class="{ 'is-entering': entering }" :style="{ width: `${size * magnify}px`, height: `${height * magnify}px`, '--dial-hold': `${hold}px` }">
    <svg :width="size * magnify" :height="height * magnify" :viewBox="`0 ${top} ${size} ${height}`" aria-hidden="true">
      <defs>
        <!-- Bloom: the strokes twice blurred under themselves, like a lit HUD. -->
        <filter :id="glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="2.4" result="wide" />
          <feGaussianBlur in="SourceGraphic" stdDeviation="0.8" result="near" />
          <feMerge>
            <feMergeNode in="wide" />
            <feMergeNode in="near" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <!-- Sunset up the dial: lux at the bottom, the primary pink toward the ends. -->
        <linearGradient :id="sunset" gradientUnits="userSpaceOnUse" x1="0" :y1="center + radius + 26" x2="0" :y2="center + radius * 0.55">
          <stop offset="0" class="sun-top" />
          <stop offset="0.45" class="sun-mid" />
          <stop offset="1" class="sun-low" />
        </linearGradient>
      </defs>
      <g :filter="`url(#${glow})`" :stroke="`url(#${sunset})`" :fill="`url(#${sunset})`">
        <path v-if="track" class="dial-track" :d="track" />
        <g v-for="tick in ticks" :key="tick.scale" class="dial-step" :opacity="tick.opacity" :class="tick.kind && `dial-${tick.kind}`" :style="tickTiming(tick.scale, tick.angle)">
          <line class="dial-tick" :class="{ 'is-major': tick.major }" pathLength="1" :x1="tick.inner.x" :y1="tick.inner.y" :x2="tick.outer.x" :y2="tick.outer.y" />
          <path v-if="tick.kind === 'native'" class="dial-gem" :d="diamond(tick.gem)" />
          <text
            v-if="tick.label"
            class="dial-label"
            :x="tick.text.x"
            :y="tick.text.y"
            :transform="`rotate(${-tick.angle} ${tick.text.x} ${tick.text.y})`"
          >{{ tick.label }}</text>
        </g>
        <g class="dial-pointer">
        <line class="dial-mark" :x1="markStart.x" :y1="markStart.y" :x2="markEnd.x" :y2="markEnd.y" />
        <path class="dial-chevron" :d="chevron" />
        </g>
        <g class="dial-readout" :class="{ 'is-native': readout.native }">
          <rect :x="readoutAt.x - 29" :y="readoutAt.y - 10.5" width="58" height="21" rx="10.5" />
          <text :x="readoutAt.x" :y="readoutAt.y">{{ readout.text }}</text>
        </g>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.zoom-dial {
  position: relative;
  /* The readout, not the top edge, sits on the anchor's point. */
  margin-top: calc(-1 * var(--dial-hold));
  pointer-events: none;
}
svg {
  position: relative;
  display: block;
  overflow: visible;
  font-family: inherit;
}
.sun-top { stop-color: hsl(var(--lux)); }
.sun-mid { stop-color: hsl(var(--primary-light)); }
.sun-low { stop-color: hsl(var(--primary-dark)); }
.dial-track { fill: none; stroke-width: 1.2; opacity: 0.6; }
.dial-tick { fill: none; stroke-width: 1.4; stroke-linecap: round; opacity: 0.9; }
.dial-tick.is-major { stroke-width: 2; opacity: 1; }
.dial-label {
  stroke: none;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-anchor: middle;
  dominant-baseline: central;
  font-variant-numeric: tabular-nums;
}
.dial-fit .dial-label { opacity: 0.7; }
.dial-native .dial-tick { stroke: hsl(48deg 100% 88%); stroke-width: 2; }
.dial-native .dial-label, .dial-native .dial-gem { fill: hsl(48deg 100% 88%); stroke: none; }
.dial-mark { stroke-width: 1.6; stroke-linecap: round; }
.dial-chevron { fill: none; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.dial-readout rect { fill: hsl(var(--compl-background) / 35%); stroke-width: 1; opacity: 0.9; }
.dial-readout text {
  stroke: none;
  font-size: 12.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-anchor: middle;
  dominant-baseline: central;
  font-variant-numeric: tabular-nums;
}
.dial-readout.is-native text { fill: hsl(48deg 100% 88%); }

/* Appearing and leaving; see the script. */
.dial-tick { stroke-dasharray: 1 1; }
.dial-readout, .dial-pointer { transform-box: fill-box; transform-origin: center; }
.is-entering .dial-tick { animation: tick-draw 180ms var(--gallery-ease) var(--in) both; }
.is-entering .dial-label, .is-entering .dial-gem { animation: fade-in 150ms var(--gallery-ease) calc(var(--in) + 40ms) both; }
.is-entering .dial-track { animation: fade-in 220ms var(--gallery-ease) both; }
.is-entering .dial-pointer { animation: pointer-in 160ms var(--gallery-ease) both; }
.is-entering .dial-readout { animation: readout-in 220ms var(--gallery-ease) 50ms both; }
.dial-anchor-leave-active .dial-tick { animation: tick-draw 220ms ease-in var(--out) reverse both; }
.dial-anchor-leave-active .dial-label,
.dial-anchor-leave-active .dial-gem { animation: fade-in 160ms ease-in var(--out) reverse both; }
.dial-anchor-leave-active .dial-track { animation: fade-in 300ms ease-in 120ms reverse both; }
.dial-anchor-leave-active .dial-readout { animation: readout-in 220ms ease-in 250ms reverse both; }
.dial-anchor-leave-active .dial-pointer { animation: pointer-in 200ms ease-in 320ms reverse both; }
@keyframes tick-draw {
  from { stroke-dashoffset: 1; opacity: 0; }
  35% { opacity: 1; }
  to { stroke-dashoffset: 0; opacity: 1; }
}
@keyframes fade-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes pointer-in { from { opacity: 0; transform: translateY(7px); } to { opacity: 1; transform: none; } }
@keyframes readout-in { from { opacity: 0; transform: scale(0.7); } 70% { opacity: 1; transform: scale(1.06); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) {
  .is-entering *, .dial-anchor-leave-active .zoom-dial * { animation: none !important; }
}
.dial-readout.is-native rect { stroke: hsl(48deg 100% 88%); }
</style>
