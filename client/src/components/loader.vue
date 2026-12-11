<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'

// The loader mark from assets/loader.svg. It draws in currentColor, so a
// parent's color or the color prop sets it, and --loader-size or the size
// prop sets its size. The mask fades part of the strokes, and the strokes
// pulse in a wave from the bottom up.
// failed: the mark falls apart and stays fallen until failed is false.
// still: it is already fallen when it appears (the heap, without the fall), for a
// mark that stands in for one already on screen, as in the post carousel.
const props = withDefaults(defineProps<{ size?: string; color?: string; failed?: boolean; still?: boolean }>(), { failed: false, still: false })

const id = useId().replace(/[^\w-]/g, '')
const mask = `tanaka-loader-mask-${id}`
const fade = `tanaka-loader-fade-${id}`

// Strokes ordered from the bottom row up; strokes on the same row fade together.
const segments = [
  { row: 0, d: 'M111.872 143.82C110.478 144.323 109.057 144.759 107.614 145.135C107.147 145.256 106.667 145.312 106.185 145.312H72.7764C69.2765 145.312 67.011 141.616 68.5996 138.497C69.3997 136.927 71.0136 135.938 72.7764 135.938H109.609C115.096 135.938 117.033 141.956 111.872 143.82Z' },
  { row: 1, d: 'M129.708 117.188C133.31 117.188 135.804 120.828 134.151 124.029C133.312 125.655 131.625 126.562 129.796 126.562H82.3272C78.8273 126.562 76.5618 122.866 78.1504 119.747C78.9505 118.177 80.5643 117.188 82.3272 117.188H129.708Z' },
  { row: 2, d: 'M136.036 98.4375C139.038 98.4375 141.32 101.187 140.71 104.127C140.255 106.322 138.308 107.812 136.066 107.812H84.3573C84.2989 107.812 84.2611 107.751 84.2876 107.699C84.3012 107.672 84.3287 107.656 84.3586 107.656L84.7737 107.663C85.2611 107.667 85.8119 107.661 86.3557 107.661C92.5282 107.661 96.311 105.62 98.7602 102.059C100.158 100.027 102.263 98.4375 104.73 98.4375H136.036Z' },
  { row: 3, d: 'M139.035 79.6875C141.861 79.6875 144.046 82.2816 143.699 85.0863C143.409 87.4412 141.417 89.0625 139.044 89.0625H103.357C103.123 89.0625 102.944 88.8538 102.979 88.622L103.124 87.6465C103.254 86.7729 103.383 85.876 103.509 84.9548C103.923 81.951 106.47 79.6875 109.502 79.6875H139.035Z' },
  { row: 4, d: 'M145.744 66.1788C146.013 63.4197 143.851 60.9375 141.078 60.9375H110.431C108.027 60.9375 106.004 62.9027 105.765 65.2942C105.489 68.0516 107.664 70.3125 110.435 70.3125H141.084C143.497 70.3125 145.51 68.5811 145.744 66.1788Z' },
  { row: 5, d: 'M53.3586 42.1875C53.4441 42.1875 53.5169 42.2609 53.5002 42.3447C53.3358 44.444 53.0395 46.2928 52.6305 47.9209C52.0581 50.1995 49.8709 51.5625 47.5215 51.5625H13.2404C10.6516 51.5625 8.55295 49.4638 8.55295 46.875C8.55295 44.2861 10.6516 42.1875 13.2404 42.1875H53.3586Z' },
  { row: 5, d: 'M147.963 42.3447C147.848 43.6157 147.733 44.8709 147.62 46.1105C147.338 49.199 144.748 51.5625 141.646 51.5625H95.7385C92.7815 51.5625 90.6463 48.7346 91.3316 45.8582C91.8003 43.8908 93.5481 42.1875 95.5705 42.1875H147.82C147.905 42.1875 147.971 42.2603 147.963 42.3447Z' },
  { row: 6, d: 'M48.7821 23.4375C51.3582 23.4375 53.4483 25.2222 53.4692 27.7982C53.4903 30.3945 51.3965 32.8125 48.8001 32.8125H13.2404C10.6516 32.8125 8.55295 30.7138 8.55295 28.125C8.55295 25.5361 10.6516 23.4375 13.2404 23.4375H48.7821Z' },
  { row: 6, d: 'M149.217 28.5495C148.997 30.9639 146.973 32.8125 144.549 32.8125H97.5628C95.0387 32.8125 93.0251 30.779 92.9841 28.2553C92.9422 25.6762 94.9717 23.4375 97.5511 23.4375H144.549C147.305 23.4375 149.467 25.8044 149.217 28.5495Z' }
]

const root = ref<SVGSVGElement>()

// The failure. The stem stays; the segments fall to a heap at the bottom of the
// viewBox, tumble, and blink through palette colours. Each row is where the
// segment above (bottom row first) comes to rest, in viewBox units: x and y
// translate (y grows downward), r tilt in degrees, t start delay in ms, and c
// the palette index it starts blinking from. Measured from the hand-drawn
// failed pieces. Keyframes are built when it plays, with the Web Animations API.
const FAIL_REST = [
  { x: 18, y: 2, r: 0, t: 0, c: 0 },
  { x: -22.3, y: 13.4, r: -13.6, t: 70, c: 1 },
  { x: 11.3, y: 29.8, r: 31.9, t: 140, c: 2 },
  { x: -13.8, y: 31.3, r: 5.3, t: 200, c: 0 },
  { x: 33.6, y: 71.6, r: 19.8, t: 260, c: 1 },
  { x: -57.5, y: 95.8, r: 0, t: 320, c: 2 },
  { x: 78.6, y: 90.2, r: 11.3, t: 340, c: 0 },
  { x: 9.9, y: 31.3, r: -57.9, t: 400, c: 1 },
  { x: 24.5, y: 90.1, r: 30.2, t: 430, c: 2 }
] as const
// Palette tokens from styles/color.css, read when the failure starts.
const FAIL_PALETTE = ['--primary-dark', '--primary-light', '--accent', '--neutral-light'] as const
const FAIL_DURATION = 1000
// The shock is the mark's own colour, darkened, so it works for any colour.
const FAIL_SHOCK = 'color-mix(in oklab, currentColor 60%, black)'

const at = (dx: number, dy: number, rot: number) => `translate(${dx}px, ${dy}px) rotate(${rot}deg)`
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

let animations: Animation[] = []
let restoreMark: (() => void) | undefined

// Puts the mark into its failed state. Each piece pivots on its own centre, the
// idle wave pauses, the fade mask (a 150 x 150 rect) is dropped so the heap can
// spill past the box, and every segment takes the shock colour. Then the pieces
// fall and blink, or under reduced motion go straight to rest.
function fail() {
  recover()
  const svg = root.value
  if (!svg) return
  const segments = [...svg.querySelectorAll<SVGPathElement>('.loader-segment')]
  const masked = [...svg.querySelectorAll<SVGGElement>('g[mask]')]
  const saved = segments.map((el) => [el.style.transform, el.style.transformBox, el.style.transformOrigin, el.style.animation, el.style.fill])

  for (const g of masked) g.style.setProperty('mask', 'none')
  segments.forEach((el) => {
    el.style.transformBox = 'fill-box'
    el.style.transformOrigin = '50% 50%'
    el.style.animation = 'none'
    el.style.fill = FAIL_SHOCK
  })
  restoreMark = () => {
    for (const g of masked) g.style.removeProperty('mask')
    segments.forEach((el, i) => {
      const [transform, box, origin, animation, fill] = saved[i]
      el.style.transform = transform
      el.style.transformBox = box
      el.style.transformOrigin = origin
      el.style.animation = animation
      el.style.fill = fill
    })
  }

  if (reduced() || props.still) {
    segments.forEach((el, i) => {
      const p = FAIL_REST[i]
      if (p) el.style.transform = at(p.x, p.y, p.r)
    })
    return
  }

  const styles = getComputedStyle(document.documentElement)
  const colours = FAIL_PALETTE.map((token) => `hsl(${styles.getPropertyValue(token).trim()})`)
  segments.forEach((el, i) => {
    const p = FAIL_REST[i]
    if (!p) return
    animations.push(el.animate([
      { transform: at(0, 0, 0), easing: 'cubic-bezier(0.55, 0, 1, 0.45)' },
      { transform: at(p.x, p.y, p.r), offset: 0.62, easing: 'cubic-bezier(0, 0.55, 0.45, 1)' },
      { transform: at(p.x, p.y - 3, p.r * 0.8), offset: 0.76, easing: 'ease-in-out' },
      { transform: at(p.x, p.y, p.r), offset: 0.88 },
      { transform: at(p.x, p.y, p.r) }
    ], { duration: FAIL_DURATION, delay: p.t, fill: 'forwards' }))
    // The glitch: hard steps through palette colours, then the shock colour.
    const seq = [p.c, (p.c + 1) % colours.length, p.c, (p.c + 2) % colours.length, p.c, (p.c + 1) % colours.length]
    animations.push(el.animate(seq.map((c, n) => ({ fill: colours[c], offset: n / seq.length, easing: 'step-end' })), { duration: FAIL_DURATION, delay: p.t, fill: 'none' }))
  })
}

function recover() {
  for (const a of animations) a.cancel()
  animations = []
  restoreMark?.()
  restoreMark = undefined
}

onMounted(() => {
  if (props.failed) fail()
})
watch(() => props.failed, (failed) => (failed ? fail() : recover()))
onBeforeUnmount(recover)
</script>

<template>
  <svg
    ref="root"
    class="loader"
    viewBox="0 0 150 150"
    fill="none"
    aria-hidden="true"
    focusable="false"
    :style="{ '--loader-size': size, color }"
  >
    <defs>
      <linearGradient :id="fade" x1="0" y1="75" x2="150" y2="75" gradientUnits="userSpaceOnUse">
        <stop offset="0.201514" stop-color="white" />
        <stop offset="0.345034" stop-color="white" stop-opacity="0.3" />
        <stop offset="0.395586" stop-color="white" />
      </linearGradient>
      <mask :id="mask" style="mask-type: alpha" maskUnits="userSpaceOnUse" x="0" y="0" width="150" height="150">
        <rect width="150" height="150" :fill="`url(#${fade})`" />
      </mask>
    </defs>
    <g :mask="`url(#${mask})`" fill="currentColor">
      <path v-for="(segment, index) in segments" :key="index" class="loader-segment" :style="{ '--row': segment.row }" :d="segment.d" />
    </g>
    <path fill="currentColor" d="M88.2969 0C88.2969 33.9134 87.9313 63.0963 78.4863 87.0674C68.2117 113.144 48.4849 132.624 17.1055 147.527L0 109.583C25.9042 97.2798 36.0821 85.9232 41.3906 72.4502C47.5286 56.8717 48.4248 35.8624 48.4248 0H88.2969ZM58.3975 10C58.2168 39.7952 56.9851 60.1503 50.6943 76.1162C44.8888 90.8505 34.359 102.667 13.0449 114.187L21.9092 133.85C46.125 120.542 61.0199 104.118 69.1826 83.4014C76.9477 63.6937 78.1156 39.7021 78.2715 10H58.3975Z" />
  </svg>
</template>

<style scoped>
.loader {
  display: inline-block;
  width: var(--loader-size, 2.5rem);
  height: var(--loader-size, 2.5rem);
  flex: none;
  overflow: visible;
}

/* A wave: every row fades out and back in over the same time without a pause,
   each a step behind the row below it. The negative delay starts the wave
   already in motion. */
.loader-segment {
  animation: loader-segment 1.4s ease-in-out infinite;
  animation-delay: calc(var(--row) * 140ms - 1.4s);
}

@keyframes loader-segment {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.1; }
}

@media (prefers-reduced-motion: reduce) {
  .loader-segment { animation-duration: 2.8s; animation-delay: calc(var(--row) * 280ms - 2.8s); }
}
</style>
