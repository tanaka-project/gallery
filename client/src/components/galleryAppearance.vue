<script setup lang="ts">
import { computed, useId } from 'vue'
import { liveColumns, useGalleryLayout } from '@/modules/galleryLayout'
import { blurredRatings, revealBlurred, setRatingBlur } from '@/modules/preferences'
import { postPeekEnabled } from '@/modules/postPeek'
import { ratingOptions, type SearchRating } from '@/modules/searchQuery'

// Thumbnail size, shape and blurred ratings for every post grid. The search
// form also sets blur, beside leaving ratings out of the search.
withDefaults(defineProps<{ ratings?: boolean; poolPreviews?: boolean }>(), { ratings: true })
const { square, columns, range, setColumns } = useGalleryLayout()
const id = useId()

// The slider steps through the column counts that fit the grid, larger
// thumbnails to the right. Dragging moves the grid through the fractions in
// between and releasing settles on the nearest count.
const steps = computed(() => range.value.max - range.value.min)
const shown = computed(() => liveColumns.value ?? columns.value)
const count = computed(() => Math.max(1, Math.round(shown.value)))
const valueText = computed(() => `${count.value} per row`)

// The slider settles on whole steps; the grid follows it in between.
const settled = computed({
  get: () => range.value.max - columns.value,
  set: (next: number) => setColumns(range.value.max - next)
})
function live(next: number | undefined) {
  liveColumns.value = next === undefined ? undefined : range.value.max - next
}

const shapes = [{ value: 'original', label: 'Original' }, { value: 'square', label: 'Square' }] as const
const onOff = [{ value: false, label: 'Off' }, { value: true, label: 'On' }]
// Pools share the blur preference, but hiding artwork never filters pools.
const allRatings = ratingOptions.map(option => option.value)
const visiblePreviews = computed<SearchRating[]>({
  get: () => allRatings.filter(value => !blurredRatings.value.includes(value)),
  set: visible => { blurredRatings.value = allRatings.filter(value => !visible.includes(value)) }
})
const blurStates = [{ value: 'blur', label: 'Blur' }, { value: 'on', label: 'On' }] as const
</script>

<template>
  <div class="gallery-appearance">
    <template v-if="!poolPreviews">
      <div class="appearance-size">
        <div class="appearance-head">
          <span :id="`${id}-size`" class="appearance-title">Thumbnails</span>
          <span class="appearance-count" aria-hidden="true">{{ valueText }}</span>
        </div>
        <RangeSlider
          v-model="settled"
          :max="Math.max(1, steps)"
          dots
          :disabled="steps < 1"
          :labelledby="`${id}-size`"
          :value-text="valueText"
          @live="live"
        />
      </div>
      <div class="appearance-rating">
        <span :id="`${id}-shape`" class="appearance-title">Shape</span>
        <StateSwitch
          :model-value="square ? 'square' : 'original'"
          :options="shapes"
          :labelledby="`${id}-shape`"
          @update:model-value="square = $event === 'square'"
        >
          <template #icon="{ value: shape }">
            <span class="shape-glyph" :class="{ 'shape-glyph-square': shape === 'square' }" aria-hidden="true" />
          </template>
        </StateSwitch>
      </div>
      <div class="appearance-rating appearance-peek">
        <span :id="`${id}-peek`" class="appearance-title">Details on hover</span>
        <StateSwitch v-model="postPeekEnabled" :options="onOff" :labelledby="`${id}-peek`" />
      </div>
    </template>
    <div v-if="poolPreviews" class="appearance-ratings">
      <span :id="`${id}-previews`" class="appearance-title">Pool previews</span>
      <RatingPicker v-model="visiblePreviews" visibility-only :labelledby="`${id}-previews`" />
      <button v-if="revealBlurred" type="button" class="button button-xs" data-shortcut="reveal"
        @click="revealBlurred = false">Showing all · Resume hiding</button>
      <span v-else class="preview-note">Ratings hidden here are blurred in Posts.</span>
    </div>
    <div v-else-if="ratings" class="appearance-ratings" role="group" :aria-labelledby="`${id}-blur`">
      <span :id="`${id}-blur`" class="appearance-title">Blur previews</span>
      <div v-for="option in ratingOptions" :key="option.value" class="appearance-rating">
        <span :id="`${id}-${option.value}`">{{ option.label }}</span>
        <StateSwitch
          :model-value="blurredRatings.includes(option.value) ? 'blur' : 'on'"
          :options="blurStates"
          :labelledby="`${id}-${option.value}`"
          @update:model-value="setRatingBlur(option.value, $event === 'blur')"
        >
          <template #icon="{ value: state }"><RatingStateIcon :state="state" /></template>
        </StateSwitch>
      </div>
    </div>
  </div>
</template>

<style scoped>
.gallery-appearance {
  display: grid;
  gap: var(--space-4);
}

.appearance-size {
  display: grid;
  gap: var(--space-2);
}

.appearance-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.appearance-count {
  flex: 1;
  white-space: nowrap;
  font-size: var(--type-control-m);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

/* Original previews draw as a tall tile, square ones as a square, as in the
   indicator that opens these controls. */
.shape-glyph {
  width: 0.55rem;
  height: 0.8rem;
  border: 2px solid currentColor;
  border-radius: calc(var(--radius-xs) / 2);
}

.shape-glyph-square {
  width: 0.7rem;
  height: 0.7rem;
}

.appearance-ratings {
  display: grid;
  gap: var(--space-2);
}

.preview-note {
  color: hsl(var(--text-muted));
  font-size: var(--type-meta);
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
  gap: var(--space-3);
  font-size: var(--type-control-m);
  font-weight: 700;
}
</style>
