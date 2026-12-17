<script setup lang="ts">
import { computed, nextTick, ref, toRefs, watch } from 'vue'
import { useResizeObserver } from '@vueuse/core'
import { reduceMotion } from '@/modules/interfaceSettings'
import { cssDuration, cssEase } from '@/modules/motion'

const props = defineProps<{
  items: { key: string; day: string; ratios: number[] }[]
  beside: boolean
  height: number
  square: boolean
}>()
const { beside, height, square } = toRefs(props)
const expanded = ref(new Set<string>())
const firstMedia = computed(() => props.items.findIndex(item => item.ratios.length))

// Every visit shares the same media width, including visits with just one tile.
const firstStrip = ref<HTMLElement>()
const width = ref(0)
useResizeObserver(firstStrip, ([entry]) => { width.value = entry.contentRect.width })
const gap = 8
function arrange(ratios: number[]) {
  const count = ratios.length
  const available = width.value
  if (!available) return []
  const columns = Math.max(1, Math.floor((available + gap) / (height.value + gap)))
  const side = Math.min(available, height.value)
  const rows = []
  let start = 0
  while (start < count) {
    const tiles = []
    let sum = 0
    while (start < count) {
      const id = start
      const ratio = square.value ? 1 : ratios[id]
      const room = available - gap * tiles.length
      // Stop on the side of the row break closest to the requested height.
      if (tiles.length && (square.value ? tiles.length >= columns :
        (room + gap) / sum + room / (sum + ratio) < 2 * height.value)) break
      tiles.push({ id, ratio, before: sum, origin: '50%' })
      sum += ratio
      start++
    }
    const fit = (available - gap * (tiles.length - 1)) / sum
    const size = square.value ? side : start === count ? Math.min(height.value, fit) : fit
    // A lifted tile grows inward from the strip's edges, as in the gallery.
    tiles.forEach((tile, j) => {
      const first = j === 0
      const last = (tile.before + tile.ratio) * size + j * gap >= available - 1
      tile.origin = first === last ? '50%' : first ? '0%' : '100%'
    })
    rows.push({ tiles, size })
  }
  return rows
}
const groups = computed(() => props.items.map(({ key, day, ratios }) => {
  const rows = arrange(ratios)
  const visible = expanded.value.has(key) ? rows : rows.slice(0, 2)
  const hidden = ratios.length - visible.reduce((n, row) => n + row.tiles.length, 0)
  return { key, day, visible, hidden, more: rows.length > 2 }
}))
// Row breaks can reparent a thumbnail. Match by visit and post across both
// layouts, capturing the current frame before interrupting an earlier move.
const timeline = ref<HTMLElement>()
const moving = new Set<Animation>()
function measure() {
  const elements = timeline.value!.querySelectorAll<HTMLElement>('[data-motion-key]')
  return new Map(Array.from(elements, el => [el.dataset.motionKey!, { el, rect: el.getBoundingClientRect() }] as const))
}
function stopMoves() {
  for (const move of moving) move.cancel()
  moving.clear()
}
watch(height, stopMoves)
watch([beside, square], async () => {
  if (!timeline.value || reduceMotion()) return stopMoves()
  const before = measure()
  stopMoves()
  await nextTick()
  // Resolve the new column width before paint, ahead of ResizeObserver.
  if (!firstStrip.value) return
  width.value = firstStrip.value.getBoundingClientRect().width
  await nextTick()
  if (!timeline.value) return
  const easing = cssEase('--ease-out-soft')
  const after = measure()
  // A collapsed visit may now fit fewer posts. Fade the old crops in
  // place without reserving space or including them in the next measure.
  const root = timeline.value.getBoundingClientRect()
  for (const [key, { el, rect }] of before) {
    if (after.has(key) || !el.classList.contains('preview-tile') || rect.bottom < 0 || rect.top > innerHeight) continue
    const ghost = el.cloneNode(true) as HTMLElement
    ghost.inert = true
    delete ghost.dataset.motionKey
    Object.assign(ghost.style, {
      left: rect.left - root.left + 'px', top: rect.top - root.top + 'px',
      width: rect.width + 'px', height: rect.height + 'px', pointerEvents: 'none'
    })
    timeline.value.append(ghost)
    const fade = ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: cssDuration('--dur-snap'), easing, fill: 'forwards' })
    moving.add(fade)
    fade.onfinish = fade.oncancel = () => {
      ghost.remove()
      moving.delete(fade)
    }
  }
  for (const [key, { el, rect }] of after) {
    const from = before.get(key)?.rect
    if (Math.min(from?.top ?? rect.top, rect.top) > innerHeight || Math.max(from?.bottom ?? rect.bottom, rect.bottom) < 0) continue
    const frames: Keyframe[] = from ? [
      {
        transform: `translate(${from.left - rect.left}px, ${from.top - rect.top}px)`,
        // Resize the crop itself so the artwork never stretches.
        ...(el.classList.contains('preview-tile') && { width: from.width + 'px', height: from.height + 'px' })
      },
      { transform: 'none' }
    ] : [{ opacity: 0 }, { opacity: 1 }]
    const move = el.animate(frames, { duration: cssDuration('--dur-glide'), easing })
    moving.add(move)
    move.onfinish = () => moving.delete(move)
  }
})
</script>

<template>
  <div ref="timeline" class="timeline" :class="{ beside }">
    <template v-for="(group, i) in groups" :key="group.key">
      <h2 v-if="group.day !== groups[i - 1]?.day" class="section-title grad-type" :data-motion-key="`day-${i}`">{{ group.day }}</h2>
      <article :data-visit="group.key">
        <div class="context" :data-motion-key="`visit-${i}`">
          <slot name="context" :index="i" />
        </div>
        <div v-if="items[i].ratios.length" :ref="el => { if (i === firstMedia) firstStrip = el as HTMLElement }" class="strip" :style="{ '--gap': gap + 'px' }">
          <div v-for="(row, r) in group.visible" :key="r" class="preview-row" :style="{ height: row.size + 'px' }">
            <div v-for="(tile, j) in row.tiles" :data-motion-key="`${i}-${tile.id}`" :key="tile.id" class="preview-tile" :style="{ left: (tile.before * row.size + j * gap) + 'px', width: tile.ratio * row.size + 'px' }">
              <slot name="tile" :index="i" :position="tile.id" :size="row.size" :ratio="tile.ratio" :origin="tile.origin" />
            </div>
          </div>
          <button v-if="group.more" :data-motion-key="`more-${i}`" class="button button-quiet button-s button-hang" :aria-expanded="expanded.has(group.key)" @click="expanded.has(group.key) ? expanded.delete(group.key) : expanded.add(group.key)">
            {{ group.hidden ? '+' + group.hidden + ' more' : 'Show less' }}
          </button>
        </div>
      </article>
    </template>
  </div>
</template>

<style scoped>
.timeline {
  position: relative;
  width: 100%;
  --rail: var(--space-5);
}
h2 { margin: var(--space-5) 0; }
article {
  position: relative;
  padding: 0 0 var(--space-6) var(--rail);
  /* The gutter before the rail holds a visit's actions (recentTimeline). */
  margin-inline-start: calc(var(--size-m) + var(--space-2) + var(--space-3) / 2);
  border-inline-start: 1px solid hsl(var(--line));
  display: grid;
  gap: var(--space-3);
}
.context::before {
  content: '';
  position: absolute;
  top: var(--space-1);
  inset-inline-start: calc(-1 * var(--rail));
  transform: translateX(-50%);
  width: var(--space-3);
  height: var(--space-3);
  border-radius: 50%;
  background: var(--primary-gradient);
}
.beside article { grid-template-columns: min(26%, 21rem) minmax(0, 1fr); }
.context { min-width: 0; position: relative; line-height: 1.5; }
.preview-row { position: relative; }
.strip { display: flex; gap: var(--gap); flex-direction: column; min-width: 0; }
.strip button { align-self: flex-start; }
.preview-tile:focus-within { z-index: 1; }
@media (hover: hover) {
  .preview-tile:hover { z-index: 2; }
}
.preview-tile {
  position: absolute;
  height: 100%;
  border-radius: var(--radius-s);
}
@media (max-width: 700px) {
  .timeline { --rail: var(--space-4); }
  article { margin-inline-start: var(--space-2); }
}
</style>
