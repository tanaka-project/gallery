<script setup lang="ts">
import { computed, useId } from 'vue'
import { liveColumns, useGalleryLayout } from '@/modules/galleryLayout'
import { blurredRatings, setRatingBlur } from '@/modules/preferences'
import { postPeekEnabled } from '@/modules/postPeek'
import { ratingOptions } from '@/modules/searchQuery'

// Thumbnail size, shape and blurred ratings for every post grid. The search
// form also sets blur, beside leaving ratings out of the search.
withDefaults(defineProps<{ ratings?: boolean }>(), { ratings: true })
const { square, columns, range, setColumns } = useGalleryLayout()
const id = useId()

// The slider steps through the column counts that fit the grid, larger
// thumbnails to the right. Dragging moves the grid through the fractions in
// between and releasing settles on the nearest count.
const steps = computed(() => range.value.max - range.value.min)
const shown = computed(() => liveColumns.value ?? columns.value)
const value = computed(() => range.value.max - shown.value)
const count = computed(() => Math.max(1, Math.round(shown.value)))
const valueText = computed(() => `${count.value} per row`)

function drag(event: Event) {
  liveColumns.value = range.value.max - Number((event.target as HTMLInputElement).value)
}
function commit() {
  if (liveColumns.value === undefined) return
  setColumns(Math.round(liveColumns.value))
  liveColumns.value = undefined
}
function step(event: KeyboardEvent) {
  const { min, max } = range.value
  const target = {
    ArrowRight: columns.value - 1, ArrowUp: columns.value - 1, PageUp: columns.value - 1,
    ArrowLeft: columns.value + 1, ArrowDown: columns.value + 1, PageDown: columns.value + 1,
    Home: max, End: min
  }[event.key]
  if (target === undefined) return
  event.preventDefault()
  liveColumns.value = undefined
  setColumns(Math.max(min, Math.min(max, target)))
}
</script>

<template>
  <div class="gallery-appearance">
    <div class="appearance-size">
      <div class="appearance-head">
        <label :for="`${id}-size`" class="appearance-title">Thumbnails</label>
        <span class="appearance-count" aria-hidden="true">{{ valueText }}</span>
        <div v-thumb class="segmented segmented-small appearance-shape" role="radiogroup" aria-label="Preview shape">
          <button type="button" role="radio" aria-label="Original" data-tip="Original shape" :aria-checked="!square" @click="square = false">
            <span class="shape-glyph" aria-hidden="true" />
          </button>
          <button type="button" role="radio" aria-label="Square" data-tip="Square" :aria-checked="square" @click="square = true">
            <span class="shape-glyph shape-glyph-square" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div class="appearance-slider" :style="{ '--steps': Math.max(1, steps) }">
        <input
          :id="`${id}-size`"
          type="range"
          min="0"
          :max="Math.max(1, steps)"
          step="any"
          :value="value"
          :disabled="steps < 1"
          :aria-valuetext="valueText"
          @input="drag"
          @change="commit"
          @pointerup="commit"
          @blur="commit"
          @keydown="step"
        >
        <span class="appearance-stops" aria-hidden="true">
          <i
            v-for="stop in steps + 1"
            :key="stop"
            :class="{ 'is-current': range.max - (stop - 1) === count }"
            :style="{ '--stop': stop - 1 }"
          />
        </span>
      </div>
    </div>
    <div class="appearance-rating appearance-peek">
      <span :id="`${id}-peek`" class="appearance-title">Details on hover</span>
      <div v-thumb class="segmented segmented-small" role="radiogroup" :aria-labelledby="`${id}-peek`">
        <button type="button" role="radio" :aria-checked="!postPeekEnabled" @click="postPeekEnabled = false">Off</button>
        <button type="button" role="radio" :aria-checked="postPeekEnabled" @click="postPeekEnabled = true">On</button>
      </div>
    </div>
    <div v-if="ratings" class="appearance-ratings" role="group" :aria-labelledby="`${id}-blur`">
      <span :id="`${id}-blur`" class="appearance-title">Blur previews</span>
      <div v-for="option in ratingOptions" :key="option.value" class="appearance-rating">
        <span :id="`${id}-${option.value}`">{{ option.label }}</span>
        <div v-thumb class="segmented segmented-small" role="radiogroup" :aria-labelledby="`${id}-${option.value}`">
          <button
            type="button"
            role="radio"
            :aria-checked="blurredRatings.includes(option.value)"
            @click="setRatingBlur(option.value, true)"
          >
            <RatingStateIcon state="blur" /> Blur
          </button>
          <button
            type="button"
            role="radio"
            :aria-checked="!blurredRatings.includes(option.value)"
            @click="setRatingBlur(option.value, false)"
          >
            <RatingStateIcon state="on" /> On
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.gallery-appearance {
  display: grid;
  gap: 0.9rem;
}

.appearance-size {
  display: grid;
  gap: 0.35rem;
}

.appearance-head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.appearance-count {
  flex: 1;
  font-size: var(--type-control-m);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.appearance-shape > :not(.seg-thumb) {
  min-width: 2.4rem;
}

/* Original previews draw as a tall tile, square ones as a square, as in the
   indicator that opens these controls. */
.shape-glyph {
  width: 0.55rem;
  height: 0.8rem;
  border: 2px solid currentColor;
  border-radius: 3px;
}

.shape-glyph-square {
  width: 0.7rem;
  height: 0.7rem;
}

/* A mark under the slider for every column count, where the thumb settles. */
.appearance-slider {
  --thumb: 1rem;
  position: relative;
  display: grid;
  padding-block: 0.2rem 0.55rem;
}

.appearance-stops {
  position: absolute;
  inset: auto calc(var(--thumb) / 2) 0;
  height: 0.3rem;
  pointer-events: none;
}

.appearance-stops i {
  position: absolute;
  left: calc(var(--stop) / var(--steps) * 100%);
  width: 0.3rem;
  height: 0.3rem;
  margin-left: -0.15rem;
  border-radius: 50%;
  background: hsl(var(--neutral-light) / 28%);
  transition: background-color var(--dur-snap, var(--dur-snap)), scale var(--dur-snap, var(--dur-snap));
}

.appearance-stops i.is-current {
  background: hsl(var(--primary-light));
  scale: 1.35;
}

.appearance-slider input:disabled + .appearance-stops {
  opacity: 0.4;
}

.appearance-ratings {
  display: grid;
  gap: 0.3rem;
}

.appearance-title {
  color: hsl(var(--text-muted));
  font-size: var(--type-label);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.appearance-rating {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  font-size: var(--type-control-m);
  font-weight: 700;
}
</style>
