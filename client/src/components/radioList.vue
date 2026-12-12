<script setup lang="ts" generic="T extends string">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'

// Radios (docs/design-system.md, Radios): one of several, stacked, one option
// per row with room for a description, on real radio inputs. The rows are
// plain text, not lit rows: the track answers instead. One vertical pill
// track runs along their start, and choosing slides the sunset ball there.
// Hovering a row shows where the ball would go: a faint ghost ball on the
// track (`ghost`), or the ball stretching toward the row (`stretch`).
export interface RadioOption<V> {
  value: V
  label: string
  description?: string
}

const props = defineProps<{
  options: readonly RadioOption<T>[]
  label?: string
  labelledby?: string
  size?: 's' | 'm'
  hint?: 'ghost' | 'stretch'
}>()
const model = defineModel<T>({ required: true })
const name = useId()

const list = ref<HTMLElement>()
const track = ref({ top: 0, height: 0 })
const ball = ref(0)
const placed = ref(false)
const centres = ref<number[]>([])
const hovered = ref(-1)
let observer: ResizeObserver | undefined

// The track runs from the first row's centre to the last's, a ball's height
// longer; the ball sits on the selected row's centre.
function measure() {
  const rows = Array.from(list.value?.querySelectorAll<HTMLElement>(':scope > .radio-row') ?? [])
  if (!rows.length) return
  const size = list.value!.querySelector<HTMLElement>('.radio-track')!.offsetWidth
  ballSize.value = size
  const centre = (row: HTMLElement) => row.offsetTop + row.offsetHeight / 2
  const first = centre(rows[0])
  track.value = { top: first - size / 2, height: centre(rows[rows.length - 1]) - first + size }
  centres.value = rows.map((row) => centre(row) - first)
  const selected = props.options.findIndex((option) => option.value === model.value)
  if (selected >= 0) ball.value = centres.value[selected]
  // The first placement jumps; later ones glide.
  if (!placed.value) requestAnimationFrame(() => { placed.value = true })
}

const selectedIndex = computed(() => props.options.findIndex((option) => option.value === model.value))
// Where the pointer points, other than the chosen row.
const aim = computed(() => hovered.value >= 0 && hovered.value !== selectedIndex.value ? centres.value[hovered.value] : undefined)
// The ball leans toward the hovered row by a share of the way, at most most
// of its own size, so it reads as a pull rather than a move.
const lean = computed(() => {
  if (props.hint !== 'stretch' || aim.value === undefined) return 0
  const way = aim.value - ball.value
  return Math.sign(way) * Math.min(Math.abs(way) * 0.35, ballSize.value * 0.8)
})
const ballSize = ref(0)

function enter(index: number, event: PointerEvent) {
  if (event.pointerType === 'mouse') hovered.value = index
}

watch(model, () => { hovered.value = -1; nextTick(measure) })
watch(() => props.options, () => nextTick(measure), { deep: true })
onMounted(() => {
  measure()
  observer = new ResizeObserver(measure)
  observer.observe(list.value!)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div
    ref="list"
    class="radio-list"
    :class="`radio-list-${size ?? 'm'}`"
    role="radiogroup"
    @pointerleave="hovered = -1"
    :aria-label="label"
    :aria-labelledby="labelledby"
  >
    <label
      v-for="(option, index) in options"
      :key="option.value"
      class="radio-row"
      :class="{ 'is-chosen': index === selectedIndex, 'is-aimed': index === hovered }"
      @pointerenter="enter(index, $event)"
    >
      <input
        class="radio-input"
        type="radio"
        :name="name"
        :value="option.value"
        :checked="model === option.value"
        @change="model = option.value"
      >
      <span class="radio-text">
        <span class="radio-label">{{ option.label }}</span>
        <span v-if="option.description" class="radio-description">{{ option.description }}</span>
      </span>
    </label>
    <span
      class="radio-track"
      :class="{ 'is-placed': placed }"
      aria-hidden="true"
      :style="{ top: `${track.top}px`, height: `${track.height}px` }"
    >
      <span
        v-if="hint !== 'stretch'"
        class="radio-ghost"
        :class="{ 'is-shown': aim !== undefined }"
        :style="aim !== undefined ? { transform: `translateY(${aim}px)` } : undefined"
      />
      <span
        class="radio-ball"
        :style="{
          transform: `translateY(${ball + Math.min(0, lean)}px)`,
          height: `${ballSize + Math.abs(lean)}px`
        }"
      />
    </span>
  </div>
</template>

<style scoped>
/* The track sits as far in from a row's start as from its top and bottom,
   so a one-line row is concentric with the ball on it. */
.radio-list {
  --row: var(--size-m);
  --ball: var(--size-xs);
  --ball-inset: calc((var(--row) - var(--ball)) / 2);
  position: relative;
  display: grid;
  gap: var(--space-1);
}

.radio-row {
  position: relative;
  display: flex;
  align-items: center;
  min-height: var(--row);
  padding: var(--ball-inset) 0.75rem var(--ball-inset) calc(var(--ball-inset) + var(--ball) + var(--space-3));
  border-radius: calc(var(--ball) / 2 + var(--ball-inset));
  color: hsl(var(--text-muted));
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: color var(--dur-snap) var(--ease-out-soft);
}

/* The chosen row reads in ink; the aimed one brightens toward it. */
.radio-row.is-chosen {
  color: hsl(var(--neutral-light));
}

.radio-row.is-aimed:not(.is-chosen) {
  color: hsl(var(--neutral-light) / 88%);
}

/* The input stays real for keys, forms and screen readers, under the row. */
.radio-input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  pointer-events: none;
}

.radio-row:has(> .radio-input:focus-visible) {
  outline: 2px solid hsl(var(--primary-light));
  outline-offset: -2px;
}

/* Compact: one-line options in a dense panel, such as the search sort. */
.radio-list-s {
  --row: var(--size-s);
}

.radio-list-s .radio-row {
  padding-inline-start: calc(var(--ball-inset) + var(--ball) + var(--space-2));
}

.radio-list-s .radio-label {
  font-size: var(--type-control-m);
}

.radio-text {
  display: grid;
  gap: 0.15rem;
  min-width: 0;
}

.radio-label {
  font-size: var(--type-control-l);
  font-weight: 700;
}

.radio-description {
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
}

/* Above the rows, so their spotlight passes under the track and the ball. */
.radio-track {
  position: absolute;
  inset-inline-start: var(--ball-inset);
  z-index: 1;
  width: var(--ball);
  border-radius: 999px;
  background: var(--fill-track);
  box-shadow: var(--sunk);
  pointer-events: none;
}

.radio-ghost {
  position: absolute;
  inset: 0 0 auto;
  height: var(--ball);
  border-radius: 999px;
  background: hsl(0deg 0% 100% / 18%);
  opacity: 0;
  transition: opacity var(--dur-snap) var(--ease-out-soft), transform var(--dur-glide) var(--ease-out-soft);
}

.radio-ghost.is-shown {
  opacity: 1;
}

.radio-ball {
  position: absolute;
  inset: 0 0 auto;
  height: var(--ball);
  border-radius: 999px;
  background: linear-gradient(to bottom, var(--g-top), var(--g-bot));
  box-shadow: var(--lit);
}

.radio-track.is-placed .radio-ball {
  transition: transform var(--dur-spring) var(--ease-spring), height var(--dur-spring) var(--ease-spring);
}

html.reduce-motion .radio-track.is-placed .radio-ball {
  transition: none;
}
</style>
