<route>
name: kitchentimeline
meta:
  title: Timeline kitchen
</route>

<script setup lang="ts">
import { ref } from 'vue'
import { onClickOutside, useMediaQuery, useSessionStorage } from '@vueuse/core'

const narrow = useMediaQuery('(max-width: 700px)')
const beside = useSessionStorage('kitchen-timeline-beside', true)
const square = useSessionStorage('kitchen-timeline-square', false)
const height = useSessionStorage('kitchen-timeline-height', 138)
const open = ref(false)
const pill = ref<HTMLElement>()
const trigger = ref<HTMLButtonElement>()
onClickOutside(pill, () => { open.value = false })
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

const ratios = [0.72, 1.65, 1, 0.63, 1.45, 0.8, 0.38, 2.45, 1.2, 0.68, 1.8]
const items = visits.map(([key, , , count], i) => ({
  key, day: i < 6 ? 'Today' : 'Yesterday',
  ratios: Array.from({ length: count }, (_, j) => ratios[(i * 7 + j) % ratios.length])
}))
</script>

<template>
  <div class="page timeline">
    <header>
      <div ref="pill" class="pill" @keydown.esc="open = false; trigger?.focus()">
        <button ref="trigger" class="trigger trigger-large glass" aria-label="Thumbnail appearance" :aria-expanded="open" @click="open = !open">
          <span class="glyph" :class="{ square }" />
          <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        <PopTransition origin="100% 0%">
          <div v-if="open" class="options glass-rim">
            <div v-if="!narrow" v-thumb class="segmented" role="radiogroup" aria-label="Timeline layout">
              <button v-for="mode in [true, false]" :key="String(mode)" role="radio" :aria-checked="beside === mode" @click="beside = mode">
                {{ mode ? 'Side by side' : 'Full width' }}
              </button>
            </div>
            <strong id="thumb-size">Thumbnails</strong>
            <RangeSlider v-model="height" continuous :min="64" :max="600" labelledby="thumb-size" />
            <div class="shape">
              <span id="thumb-shape">Shape</span>
              <StateSwitch v-model="square" :options="shapes" labelledby="thumb-shape">
                <template #icon="{ value }"><span class="glyph" :class="{ square: value }" /></template>
              </StateSwitch>
            </div>
          </div>
        </PopTransition>
      </div>
    </header>
    <TimelineList :items :beside="beside && !narrow" :square :height>
      <template #context="{ index }">
        <div class="meta"><time>{{ visits[index][0] }}</time> {{ visits[index][2] }}</div>
        <strong>{{ visits[index][1] }}</strong>
      </template>
      <template #tile="{ index, position }">
        <div v-for="id in [index * 7 + position]" :key="id" class="art" :style="{ '--hue': (id * 37 + 195) % 360 }">
          <svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <circle :cx="70 + id * 17 % 65" cy="73" :r="16 + id % 17" fill="#fff5ce" />
            <path :d="`M0 125 L${40 + id * 23 % 120} 65 L200 140 V200 H0Z`" fill="currentColor" opacity=".55" />
            <path d="M0 99 Q65 155 200 102 V200 H0Z" fill="currentColor" />
            <path d="M0 140 H200 V200 H0Z" fill="white" opacity=".3" />
            <path d="M0 174 Q100 194 200 149 V200 H0Z" fill="currentColor" />
          </svg>
        </div>
      </template>
    </TimelineList>
  </div>
</template>

<style scoped>
.timeline {
  position: relative;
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
.pill { position: relative; margin-left: auto; }
.segmented button { flex: 1; white-space: nowrap; }
.options {
  position: absolute;
  right: 0;
  top: calc(100% + var(--space-2));
  width: min(18rem, 85vw);
  display: grid;
  padding: var(--space-4);
  box-sizing: border-box;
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
.meta {
  font-size: var(--type-meta);
  color: hsl(var(--text-muted));
  margin-bottom: var(--space-1);
}
time { font-variant-numeric: tabular-nums; margin-right: var(--space-2); color: hsl(var(--link)); }
.art {
  overflow: hidden;
  border-radius: inherit;
  height: 100%;
  color: hsl(var(--hue) 40% 24%);
  background: linear-gradient(hsl(var(--hue) 60% 48%), hsl(calc(var(--hue) + 60) 85% 85%) 65%, hsl(var(--hue) 45% 60%));
}
.art svg { width: 100%; height: 100%; }
@media (max-width: 1024px) {
  header { top: calc(var(--safe-top) + var(--space-2)); }
}
@media (max-width: 700px) {
  .timeline { padding-inline: var(--space-3); --rail: var(--space-4); }
}
</style>
