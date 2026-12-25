<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
import { onClickOutside } from '@vueuse/core'
import type { Tile } from '@/modules/galleryLayout'
import { galleryChapters } from '@/modules/devMode'

const props = defineProps<{
  all: Tile[]
  screen: Tile[]
  height: number
  viewport: { top: number; height: number }
  header: number
  moving: boolean
  hidden: boolean
  order?: string
}>()

const panel = ref<HTMLElement>()
const open = ref(false)
const scrolling = ref(true)
const chapters = ref(true)
const scrub = ref(false)
const bookmark = shallowRef<Tile['post']>()
const unit = ref('Auto')
const line = computed(() => Math.max(0, props.viewport.top + props.header))
const current = computed(() => {
  let anchor = props.screen[0]
  for (const tile of props.screen) {
    if (tile.top <= line.value && (!anchor || tile.top >= anchor.top)) anchor = tile
  }
  return anchor
})
const marked = computed(() => bookmark.value && props.all.find(t => t.post === bookmark.value))
const chronological = computed(() => !props.order || ['id', 'id_asc', 'id_desc'].includes(props.order))
const score = computed(() => ['score', 'score_desc', 'score_asc'].includes(props.order ?? ''))
const date = (tile: Tile) => new Date(String(tile.post.createdAt ?? ''))
const day = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' })
const month = new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric' })
const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })

// Sample the first batch only. Appending another page shouldn't re-label the grid.
const scale = computed(() => {
  if (unit.value !== 'Auto') return unit.value
  const sample = props.all.slice(0, 24)
  if (sample.length < 2) return 'Day'
  const hours = Math.abs(+date(sample[0]) - +date(sample[sample.length - 1])) / 3600000
  return hours < 12 ? 'Hour' : hours < 240 ? 'Day' : hours < 24 * 180 ? 'Month' : 'Year'
})
function label(tile: Tile, chapter = false) {
  const value = tile.post.votes?.score
  if (score.value && Number.isFinite(value)) return chapter ? '★ ' + Math.floor(value / 100) * 100 + '+' : '★ ' + value
  if (!chronological.value) return chapter ? '' : '#' + (tile.index + 1)
  const d = date(tile)
  if (!Number.isFinite(+d)) return ''
  if (!chapter) return day.format(d) + ' · ' + time.format(d)
  if (scale.value === 'Year') return String(d.getFullYear())
  if (scale.value === 'Month') return month.format(d)
  if (scale.value === 'Day') return day.format(d)
  return day.format(d).replace(/,? \d{4}$/, '') + ' · ' + String(d.getHours()).padStart(2, '0') + ':00'
}
const flags = computed(() => {
  if (!chapters.value) return []
  const result: { top: number; text: string; index: number }[] = []
  let last = -Infinity
  for (const tile of props.screen) {
    const previous = props.all[tile.index - 1]
    if (!previous || tile.top - last < 64) continue
    const text = label(tile, true)
    if (!text || text === label(previous, true)) continue
    result.push({ top: tile.top, text, index: tile.index })
    last = tile.top
  }
  return result
})
let timer: ReturnType<typeof setTimeout>
function reveal() {
  scrolling.value = true
  clearTimeout(timer)
  timer = setTimeout(() => scrolling.value = false, 1100)
}
watch(line, reveal, { immediate: true })
onUnmounted(() => clearTimeout(timer))
onClickOutside(panel, () => open.value = false)
const end = computed(() => Math.max(0, props.height - props.viewport.height + props.header))
const frozenEnd = ref<number>()
function jump(y: number) {
  window.scrollBy({ top: y - props.viewport.top - props.header, behavior: 'instant' })
}
</script>

<template>
  <div v-show="!hidden && !moving" class="markers" role="presentation">
    <span v-for="flag in flags" :key="flag.index" class="chapter" :style="{ top: flag.top + 'px' }" aria-hidden="true">
      {{ flag.text }}
    </span>
    <span v-if="marked" class="bookmark" :style="{ top: marked.top + 'px', left: marked.left + 'px' }">Last read</span>
    <div ref="panel" class="dock" @keydown.esc.stop="open = false">
      <div class="row">
        <span v-if="current && (scrolling || open)" class="stamp">{{ label(current) }}</span>
        <button class="ribbon" type="button" aria-label="Gallery chapters" :aria-expanded="open" @click="open = !open">栞</button>
      </div>
      <div v-if="open" class="options">
        <label><input v-model="chapters" type="checkbox"> Chapters</label>
        <select v-if="chronological" v-model="unit" aria-label="Chapter interval" class="button button-m">
          <option v-for="item in ['Auto', 'Hour', 'Day', 'Month', 'Year']" :key="item" :value="item">{{ item }}</option>
        </select>
        <label><input v-model="scrub" type="checkbox"> Scrubber</label>
        <button class="button button-m" @click="bookmark = current?.post; open = false">Mark here</button>
        <button v-if="marked" class="button button-m" @click="jump(marked.top); open = false">Go to last read</button>
        <button v-if="marked" class="button button-m" @click="bookmark = undefined">Remove mark</button>
        <button class="button button-quiet" @click="galleryChapters = false">Exit prototype</button>
      </div>
      <input v-if="scrub && !open && end" class="scrub" type="range" min="0" :max="frozenEnd ?? end"
        :value="Math.round(line)" aria-label="Scroll loaded posts"
        @pointerdown="frozenEnd = end" @pointerup="frozenEnd = undefined" @pointercancel="frozenEnd = undefined"
        @input="jump(($event.target as HTMLInputElement).valueAsNumber)">
    </div>
  </div>
</template>

<style scoped>
.markers {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 4;
  font-size: var(--type-meta);
  font-weight: 700;
}
.chapter, .bookmark {
  position: absolute;
  padding: var(--space-1) var(--space-4) var(--space-1) var(--space-2);
  background: hsl(var(--neutral-light));
  color: hsl(var(--surface-sunken));
  font-style: italic;
  text-transform: uppercase;
  clip-path: polygon(0 0, 100% 0, 92% 100%, 0 100%);
  transform: translateY(-50%) rotate(-3deg);
}
.bookmark {
  margin: var(--space-4) 0 0 var(--space-2);
  background: var(--primary-gradient);
  clip-path: polygon(0 0, 100% 0, 88% 50%, 100% 100%, 0 100%);
  transform: none;
}
.dock {
  position: fixed;
  top: calc(var(--header-bottom) + var(--space-3));
  right: var(--space-3);
  display: grid;
  justify-items: end;
  gap: var(--space-2);
}
.row { display: flex; align-items: center; gap: var(--space-2); }
.stamp, .options {
  background: hsl(var(--surface-sunken) / 94%);
  color: hsl(var(--neutral-light));
  box-shadow: var(--popout-shadow);
  border-radius: var(--radius-m);
  padding: var(--space-2) var(--space-3);
  font-variant-numeric: tabular-nums;
}
.stamp:empty { display: none; }
.ribbon, .options, .scrub { pointer-events: auto; }
.ribbon {
  width: var(--size-l);
  height: var(--size-l);
  background: var(--primary-gradient);
  color: hsl(var(--surface-sunken));
  font-size: var(--type-heading);
  font-weight: 700;
  padding-bottom: var(--space-2);
  cursor: pointer;
  clip-path: polygon(10% 0, 90% 0, 90% 100%, 50% 80%, 10% 100%);
}
.ribbon:focus-visible { background: hsl(var(--neutral-light)); }
.options {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  max-height: 60dvh;
  overflow: auto;
}
.options label { display: flex; align-items: center; gap: var(--space-2); min-height: var(--size-m); }
.options input, .scrub { accent-color: hsl(var(--primary-light)); }
.scrub { writing-mode: vertical-lr; height: 50dvh; width: var(--size-l); touch-action: none; }
@media (max-width: 1024px) {
  .dock { top: calc(var(--safe-top) + var(--size-l) + var(--space-3)); }
}
</style>
