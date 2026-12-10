<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import oopsArt from '@/assets/Oops.svg'

// An error message printed on Tanaka's nametag (assets/Oops.svg), read
// upside down as she sees it. The drawing is a 1280×720 scene. The text sits
// on a flat plane of PLANE_W × PLANE_H scene pixels, and a projective
// transform maps that plane onto the four corners of the tag's printable area,
// so the type follows the tag's perspective. The whole scene then scales
// uniformly with the component's width. The tag is decoration: the same
// message follows below it as plain text, which is what assistive tech reads.
const props = withDefaults(defineProps<{ message: string; failed?: boolean }>(), { failed: false })

const SCENE_W = 1280
const PLANE_W = 960
const PLANE_H = 320
// Printable area inside the tag's stitching, in scene pixels. The plane's
// top-left corner lands at the bottom-right of the tag, which turns the text
// upside down.
type Point = [number, number]
const tag = {
  topLeft: [180, 212] as Point,
  topRight: [1058, 212] as Point,
  bottomRight: [1160, 528] as Point,
  bottomLeft: [88, 528] as Point
}
const planeTransform = homography(PLANE_W, PLANE_H, [tag.bottomRight, tag.bottomLeft, tag.topLeft, tag.topRight])

// Font sizes in scene pixels. Text that does not fit at the smallest size is
// clipped on the tag; the plain message below always has all of it.
const MAX_FONT = 84
const MIN_FONT = 40

const root = ref<HTMLElement>()
const plane = ref<HTMLElement>()
const text = ref<HTMLElement>()
const scale = ref(0)
const fontSize = ref(MAX_FONT)
const overflowing = ref(false)
let observer: ResizeObserver | undefined

// Maps the rectangle (0,0)–(w,h) to the quad p0 (for 0,0), p1 (w,0), p2 (w,h)
// and p3 (0,h), as a CSS matrix3d with transform-origin 0 0.
function homography(w: number, h: number, [p0, p1, p2, p3]: Point[]) {
  const dx1 = p1[0] - p2[0], dx2 = p3[0] - p2[0], dx3 = p0[0] - p1[0] + p2[0] - p3[0]
  const dy1 = p1[1] - p2[1], dy2 = p3[1] - p2[1], dy3 = p0[1] - p1[1] + p2[1] - p3[1]
  const det = dx1 * dy2 - dx2 * dy1
  const g = (dx3 * dy2 - dx2 * dy3) / det
  const k = (dx1 * dy3 - dx3 * dy1) / det
  const a = p1[0] - p0[0] + g * p1[0], b = p3[0] - p0[0] + k * p3[0]
  const d = p1[1] - p0[1] + g * p1[1], e = p3[1] - p0[1] + k * p3[1]
  const m = [a / w, d / w, 0, g / w, b / h, e / h, 0, k / h, 0, 0, 1, 0, p0[0], p0[1], 0, 1]
  return `matrix3d(${m.map((value) => +value.toFixed(8)).join(',')})`
}

function fits() {
  const box = plane.value, content = text.value
  if (!box || !content) return true
  return content.scrollHeight <= box.clientHeight && content.scrollWidth <= box.clientWidth
}

// Finds the largest whole font size that fits the plane. Layout sizes ignore
// transforms, so the result does not depend on the scene's scale.
async function fit() {
  overflowing.value = false
  let low = MIN_FONT, high = MAX_FONT
  fontSize.value = high
  await nextTick()
  if (fits()) return
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2)
    fontSize.value = middle
    await nextTick()
    if (fits()) low = middle
    else high = middle
  }
  fontSize.value = low
  await nextTick()
  overflowing.value = !fits()
}

function measure() {
  const width = root.value?.clientWidth
  if (width) scale.value = width / SCENE_W
}

watch(() => props.message, fit)
onMounted(() => {
  measure()
  observer = new ResizeObserver(measure)
  if (root.value) observer.observe(root.value)
  void fit()
  void document.fonts?.ready.then(fit)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div class="oops">
    <div v-if="failed" class="oops-failed">
      <Loader failed size="6rem" />
    </div>
    <div v-else ref="root" class="oops-scene" aria-hidden="true">
      <img :src="oopsArt" alt="" width="1280" height="720" draggable="false">
      <div class="oops-stage" :style="{ transform: `scale(${scale})` }">
        <div ref="plane" class="oops-plane" :style="{ transform: planeTransform }">
          <p ref="text" class="oops-text" :class="{ 'is-clipped': overflowing }" :style="{ fontSize: `${fontSize}px` }">{{ message }}</p>
        </div>
      </div>
    </div>
    <p class="oops-message">{{ message }}</p>
    <div v-if="$slots.default" class="oops-actions"><slot /></div>
  </div>
</template>

<style scoped>
/* Doubled class: the pages pass their own feedback classes, whose gap would
   otherwise compete with this one. */
.oops.oops {
  display: grid;
  justify-items: center;
  gap: 0;
  width: 100%;
  max-width: 40rem;
  margin-inline: auto;
}
.oops-failed {
  display: grid;
  justify-items: center;
  padding-block: var(--space-4);
}
.oops-scene {
  position: relative;
  overflow: hidden;
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: var(--radius-m);
  user-select: none;
}
.oops-scene img {
  display: block;
  width: 100%;
  height: 100%;
}
.oops-stage {
  position: absolute;
  top: 0;
  left: 0;
  width: 1280px;
  height: 720px;
  transform-origin: 0 0;
}
.oops-plane {
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 960px;
  height: 320px;
  overflow: hidden;
  transform-origin: 0 0;
}
.oops-text {
  max-width: 100%;
  margin: 0;
  color: #2a2530;
  font-weight: 800;
  line-height: 1.12;
  letter-spacing: -0.01em;
  text-align: center;
  text-wrap: balance;
  overflow-wrap: normal;
  /* Printed ink: the shadow on the fabric shows through the letters. */
  mix-blend-mode: multiply;
}
.oops-text.is-clipped {
  display: -webkit-box;
  overflow: hidden;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}
.oops-message {
  max-width: 32rem;
  margin: 1.75rem 0 0;
  color: hsl(var(--neutral-light));
  font-size: 1rem;
  text-align: center;
  text-wrap: balance;
}
.oops-actions {
  margin-top: 1.5rem;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.5rem;
}
</style>
