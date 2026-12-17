<route>
name: kitchentimeline
meta:
  title: Timeline kitchen
</route>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onClickOutside, useElementSize, useMediaQuery, useSessionStorage } from '@vueuse/core'

const narrow = useMediaQuery('(max-width: 700px)')
const beside = useSessionStorage('kitchen-timeline-beside', true)
const square = useSessionStorage('kitchen-timeline-square', false)
const height = useSessionStorage('kitchen-timeline-height', 138)
const open = ref(false)
const pill = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
onClickOutside(pill, () => { open.value = false })
const expanded = ref(new Set<number>())
const shapes = [{ value: false, label: 'Justified' }, { value: true, label: 'Square' }]
const visits = [
  ['14:32', 'mountain · sunset · clouds', 'Danbooru', 4],
  ['14:26', 'blue sky · lake', 'All boards', 2],
  ['14:21', 'city lights · night', 'Safebooru', 0],
  ['14:18', 'Favorites', '', 9],
  ['13:57', 'mountain · sunset · clouds', 'Danbooru', 1],
  ['13:42', 'scenery · water · reflection · outdoors · no humans', 'All boards', 50],
  ['22:10', 'Latest posts', 'Safebooru', 7],
  ['21:53', 'sunrise', 'Danbooru', 3]
] as const

// Every visit shares the same media width, including visits with just one tile.
const firstStrip = ref<HTMLElement>()
const { width } = useElementSize(firstStrip)
const gap = 8
const ratios = [0.72, 1.65, 1, 0.63, 1.45, 0.8, 0.38, 2.45, 1.2, 0.68, 1.8]
function arrange(count: number, offset: number) {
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
      const id = offset + start
      const ratio = square.value ? 1 : ratios[id % ratios.length]
      const room = available - gap * tiles.length
      // Stop on the side of the row break closest to the requested height.
      if (tiles.length && (square.value ? tiles.length >= columns :
        (room + gap) / sum + room / (sum + ratio) < 2 * height.value)) break
      tiles.push({ id, ratio })
      sum += ratio
      start++
    }
    const fit = (available - gap * (tiles.length - 1)) / sum
    const size = square.value ? side : start === count ? Math.min(height.value, fit) : fit
    rows.push({ tiles, size })
  }
  return rows
}
const groups = computed(() => visits.map(([time, title, source, count], i) => {
  const rows = arrange(count, i * 7)
  const visible = expanded.value.has(i) ? rows : rows.slice(0, 2)
  const hidden = count - visible.reduce((n, row) => n + row.tiles.length, 0)
  return { time, title, source, visible, hidden, more: rows.length > 2 }
}))
</script>

<template>
  <div class="page timeline timeline-study" :class="{ beside: beside && !narrow }">
    <header>
      <div v-if="!narrow" v-thumb class="segmented" role="radiogroup" aria-label="Timeline layout">
        <button v-for="mode in [true, false]" :key="String(mode)" role="radio" :aria-checked="beside === mode" @click="beside = mode">
          {{ mode ? 'Side by side' : 'Full width' }}
        </button>
      </div>

      <div ref="pill" class="pill" @keydown.esc="open = false; trigger?.focus()">
        <button ref="trigger" class="trigger trigger-large glass" aria-label="Thumbnail appearance" :aria-expanded="open" @click="open = !open">
          <span class="glyph" :class="{ square }" />
          <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        <div v-if="open" class="options glass-rim">
          <strong id="thumb-size">Thumbnails</strong>
          <RangeSlider v-model="height" continuous :min="64" :max="300" labelledby="thumb-size" />
          <div class="shape">
            <span id="thumb-shape">Shape</span>
            <StateSwitch v-model="square" :options="shapes" labelledby="thumb-shape">
              <template #icon="{ value }"><span class="glyph" :class="{ square: value }" /></template>
            </StateSwitch>
          </div>
        </div>
      </div>
    </header>
    <template v-for="(group, i) in groups" :key="group.time">
      <h2 v-if="i === 0 || i === 6" class="grad-type">{{ i ? 'Yesterday' : 'Today' }}</h2>
      <article>
        <div class="context">
          <div class="meta"><time>{{ group.time }}</time> {{ group.source }}</div>
          <strong>{{ group.title }}</strong>
        </div>
        <div v-if="visits[i][3]" :ref="el => { if (!i) firstStrip = el as HTMLElement }" class="strip" :style="{ '--gap': gap + 'px' }">
          <div v-for="(row, r) in group.visible" :key="r" class="preview-row" :style="{ height: row.size + 'px' }">
            <div v-for="tile in row.tiles" :key="tile.id" class="preview-tile" :style="{ width: tile.ratio * row.size + 'px', '--hue': (tile.id * 37 + 195) % 360 }">
              <svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                <circle :cx="70 + tile.id * 17 % 65" cy="73" :r="16 + tile.id % 17" fill="#fff5ce" />
                <path :d="`M0 125 L${40 + tile.id * 23 % 120} 65 L200 140 V200 H0Z`" fill="currentColor" opacity=".55" />
                <path d="M0 99 Q65 155 200 102 V200 H0Z" fill="currentColor" />
                <path d="M0 140 H200 V200 H0Z" fill="white" opacity=".3" />
                <path d="M0 174 Q100 194 200 149 V200 H0Z" fill="currentColor" />
              </svg>
            </div>
          </div>
          <button v-if="group.more" class="button button-quiet button-m" :aria-expanded="expanded.has(i)" @click="expanded.has(i) ? expanded.delete(i) : expanded.add(i)">
            {{ group.hidden ? '+' + group.hidden + ' more' : 'Show less' }}
          </button>
        </div>
      </article>
    </template>
  </div>
</template>

<style scoped>
.timeline {
  width: 100%;
  --rail: var(--space-5);
}
header, .shape {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
header {
  position: sticky;
  top: calc(var(--header-bottom, 0px) + var(--space-2));
  z-index: 2;
  pointer-events: none;
}
header > * { pointer-events: auto; }
.pill { position: relative; }
.options {
  position: absolute;
  right: 0;
  top: calc(100% + var(--space-2));
  width: min(18rem, 85vw);
  display: grid;
  padding: var(--space-4);
  gap: var(--space-3);
  border-radius: var(--radius-m);
  background: var(--fill-glass);
  backdrop-filter: var(--popout-filter);
  box-shadow: var(--popout-shadow);
}
.glyph {
  display: block;
  width: var(--size-xs);
  height: var(--size-xs);
  box-sizing: border-box;
  border: 2px solid currentColor;
  border-radius: var(--radius-xs);
}
.glyph:not(.square) { height: var(--space-4); }
h2 { margin: var(--space-5) 0; }
article {
  position: relative;
  padding: 0 0 var(--space-6) var(--rail);
  margin-left: var(--space-2);
  border-left: 1px solid hsl(var(--line));
  display: grid;
  gap: var(--space-3);
}
article::before {
  content: '';
  position: absolute;
  top: var(--space-1);
  left: 0;
  transform: translateX(-50%);
  width: var(--space-3);
  height: var(--space-3);
  border-radius: 50%;
  background: var(--primary-gradient);
}
.beside article { grid-template-columns: min(26%, 21rem) minmax(0, 1fr); }
.context { line-height: 1.5; }
.meta {
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
  margin-bottom: var(--space-1);
}
time { font-variant-numeric: tabular-nums; margin-right: var(--space-2); color: hsl(var(--link)); }
.strip, .preview-row { display: flex; gap: var(--gap); }
.strip { flex-direction: column; min-width: 0; }
.strip button { align-self: flex-start; }
.preview-tile {
  overflow: hidden;
  border-radius: var(--radius-s);
  color: hsl(var(--hue) 40% 24%);
  background: linear-gradient(hsl(var(--hue) 60% 48%), hsl(calc(var(--hue) + 60) 85% 85%) 65%, hsl(var(--hue) 45% 60%));
}
.preview-tile svg { width: 100%; height: 100%; }
/* This study supplies its own appearance pill. App otherwise also mounts
   the desktop header alongside the mobile dock on pages without a grid. */
@media (max-width: 1024px) {
  :global(body:has(.timeline-study) .widescreen-header) { display: none; }
  header { top: calc(var(--safe-top) + var(--space-2)); }

  .pill { margin-left: auto; }
}
@media (max-width: 700px) {
  .timeline { padding-inline: var(--space-3); --rail: var(--space-4); }

}
</style>
